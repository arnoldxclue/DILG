import os
import re
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import pymupdf
import numpy as np
import pytesseract
from docx import Document as DocxDocument
from PIL import Image

from app.utils.config import get_settings


@dataclass
class ExtractionResult:
    ocr_status: str  # SUCCESS | PARTIAL | FAILED
    extraction_method: str  # PYMUPDF_TEXT | TESSERACT_OCR | HYBRID_PDF_OCR | PYTHON_DOCX
    page_count: int
    extracted_text: str
    ocr_confidence: Optional[float]
    warnings: List[str]
    page_details: List[Dict[str, Any]] = field(default_factory=list)


def configure_tesseract() -> Tuple[bool, Optional[str]]:
    settings = get_settings()
    if settings.TESSERACT_CMD and os.path.exists(settings.TESSERACT_CMD):
        pytesseract.pytesseract.tesseract_cmd = settings.TESSERACT_CMD
    try:
        version = str(pytesseract.get_tesseract_version())
        return True, version
    except Exception:
        return False, None


def clean_extracted_text(raw_text: str) -> str:
    if not raw_text:
        return ""
    text = unicodedata.normalize("NFKC", raw_text)
    text = text.replace("\x00", " ").replace("\r\n", "\n").replace("\r", "\n")
    # Rejoin soft hyphenated line breaks like "govern-\nment" -> "government"
    text = re.sub(r"([A-Za-z])-\n([a-z])", r"\1\2", text)
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.split("\n")]
    cleaned = "\n".join(lines)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def _auto_orient_image(gray: np.ndarray) -> np.ndarray:
    """Detect 90/180/270-degree orientation using Tesseract OSD when sufficient text exists."""
    try:
        osd = pytesseract.image_to_osd(gray, output_type=pytesseract.Output.DICT)
        rotate = int(osd.get("rotate", 0))
        if rotate == 90:
            return cv2.rotate(gray, cv2.ROTATE_90_CLOCKWISE)
        if rotate == 180:
            return cv2.rotate(gray, cv2.ROTATE_180)
        if rotate == 270:
            return cv2.rotate(gray, cv2.ROTATE_90_COUNTERCLOCKWISE)
    except Exception:
        pass
    return gray


def _deskew_image(binary_inv: np.ndarray, gray: np.ndarray) -> np.ndarray:
    """Correct small scan skew angles (-15..15 deg) via minimum area bounding rectangle."""
    coords = np.column_stack(np.where(binary_inv > 0))
    if len(coords) < 100:
        return gray
    rect = cv2.minAreaRect(coords)
    angle = rect[-1]
    if angle < -45:
        angle = -(90 + angle)
    else:
        angle = -angle
    if abs(angle) < 0.5 or abs(angle) > 15.0:
        return gray
    h, w = gray.shape[:2]
    center = (w // 2, h // 2)
    matrix = cv2.getRotationMatrix2D(center, angle, 1.0)
    return cv2.warpAffine(gray, matrix, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def preprocess_image_for_ocr(bgr_or_gray: np.ndarray) -> np.ndarray:
    if len(bgr_or_gray.shape) == 3:
        gray = cv2.cvtColor(bgr_or_gray, cv2.COLOR_BGR2GRAY)
    else:
        gray = bgr_or_gray.copy()

    h, w = gray.shape[:2]
    if w < 1200:
        scale = min(2.5, 1400.0 / max(1, w))
        gray = cv2.resize(gray, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)

    denoised = cv2.fastNlMeansDenoising(gray, h=10, templateWindowSize=7, searchWindowSize=21)
    oriented = _auto_orient_image(denoised)

    _, otsu_inv = cv2.threshold(oriented, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    deskewed = _deskew_image(otsu_inv, oriented)

    adaptive = cv2.adaptiveThreshold(
        deskewed,
        255,
        cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
        cv2.THRESH_BINARY,
        31,
        11,
    )
    return adaptive


def _run_tesseract_on_array(processed_img: np.ndarray) -> Tuple[str, Optional[float]]:
    data = pytesseract.image_to_data(
        processed_img,
        lang="eng",
        config="--oem 3 --psm 6",
        output_type=pytesseract.Output.DICT,
    )
    words: List[str] = []
    confs: List[float] = []
    n = len(data.get("text", []))
    for i in range(n):
        word = (data["text"][i] or "").strip()
        conf_raw = data["conf"][i]
        try:
            conf = float(conf_raw)
        except (TypeError, ValueError):
            conf = -1.0
        if word:
            words.append(word)
            if conf >= 0:
                confs.append(conf / 100.0)

    # Preserve readable line breaks using image_to_string after checking confidence
    text = pytesseract.image_to_string(processed_img, lang="eng", config="--oem 3 --psm 6")
    mean_conf = round(sum(confs) / len(confs), 4) if confs else None
    return text, mean_conf


def extract_text_from_file(file_path: Path, mime_type: str) -> ExtractionResult:
    warnings: List[str] = []
    ext = file_path.suffix.lower()

    if not file_path.exists() or not file_path.is_file():
        raise FileNotFoundError(f"Document file not found: {file_path}")

    tess_ok, _ = configure_tesseract()

    # 1. DOCX
    if ext == ".docx" or "wordprocessingml" in mime_type:
        try:
            doc = DocxDocument(str(file_path))
            parts: List[str] = [p.text for p in doc.paragraphs if p.text and p.text.strip()]
            for table in doc.tables:
                for row in table.rows:
                    row_cells = [cell.text.strip() for cell in row.cells if cell.text and cell.text.strip()]
                    if row_cells:
                        parts.append(" | ".join(row_cells))
            cleaned = clean_extracted_text("\n".join(parts))
            wc = len(cleaned.split())
            page_info = [{"page_number": 1, "method": "PYTHON_DOCX", "word_count": wc, "char_count": len(cleaned), "confidence": 1.0 if wc > 0 else None, "needs_review": len(cleaned) < 15}]
            if len(cleaned) < 15:
                warnings.append("DOCX document appears empty or contains no readable text.")
                return ExtractionResult("FAILED", "PYTHON_DOCX", 1, cleaned, None, warnings, page_info)
            return ExtractionResult("SUCCESS", "PYTHON_DOCX", 1, cleaned, 1.0, warnings, page_info)
        except Exception as exc:
            raise ValueError(f"Failed to read DOCX file: {exc}") from exc

    # 2. Image files (.png, .jpg, .jpeg)
    if ext in {".png", ".jpg", ".jpeg"} or mime_type.startswith("image/"):
        if not tess_ok:
            raise RuntimeError("Tesseract OCR binary is unavailable on this host.")
        img_array = np.fromfile(str(file_path), dtype=np.uint8)
        bgr = cv2.imdecode(img_array, cv2.IMREAD_COLOR)
        if bgr is None:
            # Fallback via Pillow
            with Image.open(file_path) as pil_img:
                bgr = cv2.cvtColor(np.array(pil_img.convert("RGB")), cv2.COLOR_RGB2BGR)
        processed = preprocess_image_for_ocr(bgr)
        raw_text, conf = _run_tesseract_on_array(processed)
        cleaned = clean_extracted_text(raw_text)
        wc = len(cleaned.split())
        page_info = [{"page_number": 1, "method": "TESSERACT_OCR", "word_count": wc, "char_count": len(cleaned), "confidence": conf, "needs_review": len(cleaned) < 15 or (conf is not None and conf < 0.65)}]
        if len(cleaned) < 15:
            warnings.append("Image OCR produced minimal or no readable text (possible blank/very low-quality scan).")
            return ExtractionResult("FAILED", "TESSERACT_OCR", 1, cleaned, conf, warnings, page_info)
        if conf is not None and conf < 0.55:
            warnings.append(f"Low OCR confidence ({conf:.0%}); verify extracted text carefully.")
            return ExtractionResult("PARTIAL", "TESSERACT_OCR", 1, cleaned, conf, warnings, page_info)
        return ExtractionResult("SUCCESS", "TESSERACT_OCR", 1, cleaned, conf, warnings, page_info)

    # 3. PDF files (.pdf)
    if ext == ".pdf" or mime_type == "application/pdf":
        try:
            pdf = pymupdf.open(str(file_path))
        except Exception as exc:
            raise ValueError(f"Unable to open PDF file (corrupted or unsupported): {exc}") from exc

        try:
            if pdf.is_encrypted:
                raise ValueError("PDF file is password-encrypted and cannot be processed.")
            page_count = len(pdf)
            if page_count == 0:
                warnings.append("PDF contains zero pages.")
                return ExtractionResult("FAILED", "PYMUPDF_TEXT", 0, "", None, warnings)

            page_texts: List[str] = []
            page_details: List[Dict[str, Any]] = []
            ocr_confs: List[float] = []
            used_embedded = False
            used_ocr = False

            for idx in range(page_count):
                page = pdf.load_page(idx)
                embedded = clean_extracted_text(page.get_text("text") or "")
                if len(embedded) >= 40:
                    used_embedded = True
                    page_texts.append(f"--- Page {idx + 1} ---\n{embedded}")
                    page_details.append({
                        "page_number": idx + 1,
                        "method": "PYMUPDF_TEXT",
                        "word_count": len(embedded.split()),
                        "char_count": len(embedded),
                        "confidence": 1.0,
                        "needs_review": False,
                    })
                    continue

                if not tess_ok:
                    warnings.append(f"Page {idx + 1} appears scanned, but Tesseract OCR is unavailable.")
                    if embedded:
                        used_embedded = True
                        page_texts.append(f"--- Page {idx + 1} ---\n{embedded}")
                    page_details.append({
                        "page_number": idx + 1,
                        "method": "UNAVAILABLE_OCR",
                        "word_count": len(embedded.split()),
                        "char_count": len(embedded),
                        "confidence": None,
                        "needs_review": True,
                    })
                    continue

                # Render scanned page at ~300 DPI for OCR
                pix = page.get_pixmap(matrix=pymupdf.Matrix(300 / 72.0, 300 / 72.0), alpha=False)
                img_np = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)
                bgr = cv2.cvtColor(img_np, cv2.COLOR_RGB2BGR)
                processed = preprocess_image_for_ocr(bgr)
                ocr_raw, page_conf = _run_tesseract_on_array(processed)
                ocr_clean = clean_extracted_text(ocr_raw)
                used_ocr = True
                if page_conf is not None:
                    ocr_confs.append(page_conf)
                combined_page = ocr_clean if len(ocr_clean) >= len(embedded) else embedded
                if combined_page:
                    page_texts.append(f"--- Page {idx + 1} ---\n{combined_page}")
                page_details.append({
                    "page_number": idx + 1,
                    "method": "TESSERACT_OCR",
                    "word_count": len(combined_page.split()),
                    "char_count": len(combined_page),
                    "confidence": page_conf,
                    "needs_review": len(combined_page) < 15 or (page_conf is not None and page_conf < 0.65),
                })

            full_text = clean_extracted_text("\n\n".join(page_texts))
            method = (
                "HYBRID_PDF_OCR"
                if used_embedded and used_ocr
                else ("TESSERACT_OCR" if used_ocr else "PYMUPDF_TEXT")
            )
            mean_conf = (
                round(sum(ocr_confs) / len(ocr_confs), 4)
                if ocr_confs
                else (1.0 if used_embedded else None)
            )
            if len(full_text) < 15:
                warnings.append("No readable text could be extracted from PDF pages.")
                return ExtractionResult("FAILED", method, page_count, full_text, mean_conf, warnings, page_details)
            if mean_conf is not None and mean_conf < 0.55:
                warnings.append(f"OCR confidence is low ({mean_conf:.0%}); human text check recommended.")
                return ExtractionResult("PARTIAL", method, page_count, full_text, mean_conf, warnings, page_details)
            return ExtractionResult("SUCCESS", method, page_count, full_text, mean_conf, warnings, page_details)
        finally:
            pdf.close()

    raise ValueError(f"Unsupported document format: ext='{ext}', mime='{mime_type}'")
