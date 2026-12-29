"""Reproducible evaluation script for DILG-AID AI/OCR pipeline on anonymized synthetic test files."""

import json
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pymupdf
from docx import Document as DocxDocument
from PIL import Image, ImageDraw, ImageFont

from app.schemas.analysis import AnalyzeRequest, CategoryCandidate
from app.services.analyzer import run_document_analysis
from app.utils.config import get_settings

CATEGORIES = [
    CategoryCandidate(
        id="cat-ar",
        code="ACCOMPLISHMENT_REPORT",
        name="Accomplishment Report",
        classification_keywords=["accomplishment", "activities conducted", "output", "milestone", "deliverables"],
    ),
    CategoryCandidate(
        id="cat-fr",
        code="FINANCIAL_REPORT",
        name="Financial Report",
        classification_keywords=["budget", "expenditure", "utilization", "disbursement", "liquidation", "fund"],
    ),
    CategoryCandidate(
        id="cat-res",
        code="RESOLUTION",
        name="Resolution",
        classification_keywords=["whereas", "resolved", "sanggunian", "resolution no", "unanimously"],
    ),
    CategoryCandidate(
        id="cat-mem",
        code="MEMORANDUM",
        name="Memorandum",
        classification_keywords=["memorandum", "for:", "subject:", "directive", "advisory", "hereby directed"],
    ),
    CategoryCandidate(
        id="cat-ann",
        code="ANNUAL_REPORT",
        name="Annual Report",
        classification_keywords=["annual report", "fiscal year", "year-end", "calendar year", "annual performance"],
    ),
    CategoryCandidate(
        id="cat-comp",
        code="COMPLIANCE_DOCUMENT",
        name="Compliance Document",
        classification_keywords=["compliance", "seal of good", "full disclosure", "certification", "checklist", "attestation"],
    ),
    CategoryCandidate(
        id="cat-prog",
        code="PROGRAM_REPORT",
        name="Program Report",
        classification_keywords=["program", "project implementation", "beneficiaries", "subaybayan", "monitoring"],
    ),
    CategoryCandidate(
        id="cat-oth",
        code="OTHER",
        name="Other",
        classification_keywords=["letter", "transmittal", "endorsement", "notice", "request"],
    ),
]

LABELED_SAMPLES = [
    ("ar_pdf.pdf", "pdf", "Accomplishment Report", "Subject: [DEMO] Q4 Accomplishment Report\nMunicipality of San Isidro, Province of Iloilo\nReporting Period: Q4 2026\nDate: December 10, 2026\nThe LGU conducted community trainings and completed all quarterly accomplishment deliverables and milestone activities."),
    ("fr_docx.docx", "docx", "Financial Report", "Subject: [DEMO] Quarterly Fund Utilization and Financial Report\nMunicipality of Santa Elena\nReporting Period: Q4 2026\nTotal budget allotment, expenditure, disbursement, and liquidation balances were verified by the local treasurer."),
    ("res_scan.png", "png_rotated", "Resolution", "RESOLUTION NO. 2026-14\nMunicipality of Nueva Esperanza\nWHEREAS the Sangguniang Bayan convened in regular session and unanimously resolved to adopt the updated local disaster preparedness plan."),
    ("mem_pdf.pdf", "pdf", "Memorandum", "MEMORANDUM NO. 2026-08\nFOR: All Municipal Mayors\nSUBJECT: Advisory and Directive on Quarterly Reporting\nDate: November 18, 2026\nAll focal persons are hereby directed to submit updated schedules."),
    ("ann_pdf.pdf", "pdf", "Annual Report", "Subject: [DEMO] Annual Report for Calendar Year 2026\nCity of Villa Verde\nReporting Period: FY 2026\nThis comprehensive year-end annual performance report summarizes municipal governance outcomes across fiscal year 2026."),
    ("comp_docx.docx", "docx", "Compliance Document", "Subject: [DEMO] Full Disclosure Policy Compliance Attestation\nMunicipality of San Isidro\nCertification and compliance checklist verifying adherence to Seal of Good Local Governance posting standards."),
    ("prog_pdf.pdf", "pdf", "Program Report", "Subject: [DEMO] SubayBAYAN Project Implementation and Program Report\nProgram: Potable Water Supply Intervention\nProject monitoring indicates 450 household beneficiaries reached during implementation."),
    ("oth_scan.png", "png", "Other", "Transmittal Letter\nMunicipality of Santa Elena\nDear Sir/Madam, Please find enclosed our formal endorsement letter and request for technical briefing."),
]


def _make_sample_file(path: Path, kind: str, content: str) -> str:
    if kind == "pdf":
        doc = pymupdf.open()
        page = doc.new_page()
        page.insert_text((60, 72), content, fontsize=11)
        doc.save(path)
        doc.close()
        return "application/pdf"
    if kind == "docx":
        d = DocxDocument()
        for line in content.splitlines():
            d.add_paragraph(line)
        d.save(path)
        return "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    # PNG (normal or rotated scan)
    img = Image.new("RGB", (1500, 600), color="white")
    draw = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 32)
    except Exception:
        font = ImageFont.load_default(size=24)
    if content.strip():
        draw.text((50, 70), content, fill="black", font=font)
    if kind == "png_rotated":
        img = img.rotate(2.5, expand=True, fillcolor="white")
    img.save(path)
    return "image/png"


def main() -> None:
    settings = get_settings()
    storage_root = settings.resolved_storage_root
    storage_root.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(dir=storage_root) as tmp_dir:
        tmp = Path(tmp_dir)

        results = {"transformers_enabled": {}, "rule_based_only": {}, "edge_cases": {}}

        for mode_key, enable_tf in [("rule_based_only", False), ("transformers_enabled", True)]:
            correct = 0
            durations = []
            details = []
            for idx, (fname, kind, expected_label, text) in enumerate(LABELED_SAMPLES):
                fpath = tmp / f"{mode_key}_{fname}"
                mime = _make_sample_file(fpath, kind, text)
                rel = fpath.relative_to(storage_root).as_posix()
                t0 = time.perf_counter()
                res = run_document_analysis(
                    AnalyzeRequest(
                        document_id=f"eval-{idx}",
                        file_path=rel,
                        mime_type=mime,
                        categories=CATEGORIES,
                        confidence_threshold=0.65,
                        enable_transformers=enable_tf,
                    )
                )
                elapsed = int((time.perf_counter() - t0) * 1000)
                durations.append(elapsed)
                is_ok = res.predicted_category_label == expected_label
                if is_ok:
                    correct += 1
                details.append(
                    {
                        "file": fname,
                        "expected": expected_label,
                        "predicted": res.predicted_category_label,
                        "confidence": res.confidence_score,
                        "is_low_confidence": res.is_low_confidence,
                        "ocr_status": res.ocr_status,
                        "method": res.extraction_method,
                        "duration_ms": elapsed,
                        "correct": is_ok,
                    }
                )
            results[mode_key] = {
                "dataset_size": len(LABELED_SAMPLES),
                "correct": correct,
                "accuracy_pct": round(100.0 * correct / len(LABELED_SAMPLES), 1),
                "avg_duration_ms": round(sum(durations) / len(durations), 1),
                "details": details,
            }

        # Edge cases: blank scan + ultra-short ambiguous text
        blank_path = tmp / "blank_scan.png"
        blank_mime = _make_sample_file(blank_path, "png", "")
        blank_res = run_document_analysis(
            AnalyzeRequest(
                document_id="eval-blank",
                file_path=blank_path.relative_to(storage_root).as_posix(),
                mime_type=blank_mime,
                categories=CATEGORIES,
                confidence_threshold=0.65,
                enable_transformers=False,
            )
        )

        short_path = tmp / "ambiguous_short.pdf"
        short_mime = _make_sample_file(short_path, "pdf", "Please review attached document page.")
        short_res = run_document_analysis(
            AnalyzeRequest(
                document_id="eval-short",
                file_path=short_path.relative_to(storage_root).as_posix(),
                mime_type=short_mime,
                categories=CATEGORIES,
                confidence_threshold=0.65,
                enable_transformers=True,
            )
        )

        results["edge_cases"] = {
            "blank_image": {
                "ocr_status": blank_res.ocr_status,
                "summary_text": blank_res.summary_text,
                "warnings": blank_res.warnings,
            },
            "ambiguous_low_confidence": {
                "predicted": short_res.predicted_category_label,
                "confidence": short_res.confidence_score,
                "is_low_confidence": short_res.is_low_confidence,
                "important_observations": short_res.structured_summary.important_observations,
            },
        }

        print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
