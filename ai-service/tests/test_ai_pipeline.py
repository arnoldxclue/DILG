from pathlib import Path
import tempfile

import pymupdf
import pytest
from docx import Document as DocxDocument
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont

from app.utils.config import get_settings
from main import app


@pytest.fixture()
def client():
    return TestClient(app)


@pytest.fixture()
def sample_categories():
    return [
        {
            "id": "cat-ar",
            "code": "ACCOMPLISHMENT_REPORT",
            "name": "Accomplishment Report",
            "description": "Quarterly accomplishment reports and deliverables",
            "classification_keywords": ["accomplishment", "activities", "milestone", "deliverables", "output"],
        },
        {
            "id": "cat-fr",
            "code": "FINANCIAL_REPORT",
            "name": "Financial Report",
            "description": "Budget utilization and financial disbursements",
            "classification_keywords": ["budget", "expenditure", "utilization", "disbursement", "liquidation"],
        },
        {
            "id": "cat-res",
            "code": "RESOLUTION",
            "name": "Resolution",
            "description": "Sanggunian resolutions",
            "classification_keywords": ["whereas", "resolved", "sanggunian", "resolution no"],
        },
    ]


def test_health_endpoint(client):
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["pymupdf_available"] is True
    assert body["opencv_available"] is True
    assert body["tesseract_available"] is True


def test_rejects_missing_internal_key(client):
    resp = client.post(
        "/api/v1/analyze",
        json={
            "document_id": "doc-1",
            "file_path": "nonexistent.pdf",
            "mime_type": "application/pdf",
            "categories": [],
        },
    )
    assert resp.status_code == 401


def test_analyzes_digital_pdf_docx_and_scanned_image(client, sample_categories):
    settings = get_settings()
    storage_root = settings.resolved_storage_root
    storage_root.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(dir=storage_root) as tmp_dir:
        tmp_path = Path(tmp_dir)

        # 1. Sample anonymized digital PDF
        pdf_path = tmp_path / "sample_accomplishment.pdf"
        pdf_doc = pymupdf.open()
        page = pdf_doc.new_page()
        page.insert_text(
            (72, 72),
            "Subject: [DEMO] Q4 2026 LGU Accomplishment Report\n"
            "Municipality of San Isidro, Province of Iloilo\n"
            "Reporting Period: Q4 2026\n"
            "Date: December 15, 2026\n"
            "Program: Seal of Good Local Governance\n"
            "Reference No. AR-2026-09\n\n"
            "The Municipality of San Isidro conducted community preparedness trainings "
            "and completed key accomplishment deliverables and milestone activities for Q4 2026.",
            fontsize=11,
        )
        pdf_doc.save(pdf_path)
        pdf_doc.close()

        rel_pdf = pdf_path.relative_to(storage_root).as_posix()
        resp_pdf = client.post(
            "/api/v1/analyze",
            headers={"X-Internal-Service-Key": settings.AI_SERVICE_INTERNAL_KEY},
            json={
                "document_id": "test-pdf-1",
                "file_path": rel_pdf,
                "mime_type": "application/pdf",
                "categories": sample_categories,
                "enable_transformers": False,
            },
        )
        assert resp_pdf.status_code == 200
        data_pdf = resp_pdf.json()
        assert data_pdf["ocr_status"] == "SUCCESS"
        assert data_pdf["extraction_method"] == "PYMUPDF_TEXT"
        assert len(data_pdf["page_details"]) == 1
        assert data_pdf["page_details"][0]["word_count"] > 10
        assert data_pdf["predicted_category_label"] == "Accomplishment Report"
        assert data_pdf["extracted_metadata"]["reporting_period"] == "Q4 2026"
        assert "San Isidro" in (data_pdf["extracted_metadata"]["lgu_name"] or "")
        assert data_pdf["structured_summary"]["important_observations"] == "Not found in document."

        # 2. Sample anonymized DOCX
        docx_path = tmp_path / "sample_financial.docx"
        d = DocxDocument()
        d.add_paragraph("Subject: [DEMO] Quarterly Fund Utilization and Expenditure Report")
        d.add_paragraph("Municipality of Santa Elena, Province of Iloilo")
        d.add_paragraph("Budget allotment and disbursement liquidation completed for Q3 2026.")
        d.save(docx_path)

        rel_docx = docx_path.relative_to(storage_root).as_posix()
        resp_docx = client.post(
            "/api/v1/analyze",
            headers={"X-Internal-Service-Key": settings.AI_SERVICE_INTERNAL_KEY},
            json={
                "document_id": "test-docx-1",
                "file_path": rel_docx,
                "mime_type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                "categories": sample_categories,
                "enable_transformers": False,
            },
        )
        assert resp_docx.status_code == 200
        data_docx = resp_docx.json()
        assert data_docx["extraction_method"] == "PYTHON_DOCX"
        assert data_docx["predicted_category_label"] == "Financial Report"

        # 3. Sample synthetic slightly tilted scanned PNG tested through OpenCV + Tesseract OCR
        png_path = tmp_path / "sample_scan.png"
        img = Image.new("RGB", (1400, 500), color="white")
        draw = ImageDraw.Draw(img)
        try:
            font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 36)
        except Exception:
            font = ImageFont.load_default(size=28)
        draw.text(
            (60, 80),
            "RESOLUTION NO. 2026-14\nWHEREAS the Sangguniang Bayan unanimously resolved\nto adopt the Q4 2026 compliance checklist.",
            fill="black",
            font=font,
        )
        img = img.rotate(2.5, expand=True, fillcolor="white")
        img.save(png_path)

        rel_png = png_path.relative_to(storage_root).as_posix()
        resp_png = client.post(
            "/api/v1/analyze",
            headers={"X-Internal-Service-Key": settings.AI_SERVICE_INTERNAL_KEY},
            json={
                "document_id": "test-png-1",
                "file_path": rel_png,
                "mime_type": "image/png",
                "categories": sample_categories,
                "enable_transformers": False,
            },
        )
        assert resp_png.status_code == 200
        data_png = resp_png.json()
        assert data_png["extraction_method"] == "TESSERACT_OCR"
        assert "RESOLUTION" in data_png["extracted_text"].upper()
        assert data_png["predicted_category_label"] == "Resolution"
