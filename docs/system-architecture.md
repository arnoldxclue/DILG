# System Architecture — DILG-AID

## 1. Purpose & Scope

**DILG-AID** is a role-based web platform supporting the **DILG Iloilo Provincial Office** in receiving, indexing, analyzing, reviewing, and monitoring Local Government Unit (LGU) document submissions.

Key design guarantees:
- **Human-in-the-Loop Governance:** AI classifications, metadata extractions, and summaries are stored as `SUGGESTED` records and carry explicit verification warnings until reviewed and approved/corrected by an authorized `REVIEWER` or `ADMIN`.
- **Data Privacy (RA 10173):** Confidential files are stored outside public web roots under opaque server-generated UUID paths, accessed only through authenticated and RBAC-authorized backend streams, and processed locally by the FastAPI AI/OCR microservice.
- **Demo vs. Official Record Isolation:** Sample LGUs, documents, and accounts include explicit `[DEMO]` labeling and `isDemo` flags so demonstration data is never mistaken for official DILG records.

## 2. High-Level Component Architecture

```text
+-----------------------------------+
|      Web Browser (Office UI)      |
|  React + TS + Vite + shadcn/ui    |
+-----------------+-----------------+
                  | HTTPS / REST JSON + JWT
                  v
+-----------------------------------+
|    Backend API (Express + TS)     |
|  - Auth & RBAC Middleware         |
|  - Zod Validation & Rate Limits   |
|  - Multer + Magic-Byte File Guard |
|  - Audit Log & NotificationSvc    |
|  - PDF / Excel Report Generator   |
+--------+-----------------+--------+
         |                 |
Prisma   |                 | Internal HTTP + X-Internal-Service-Key
ORM      v                 v
+----------------+  +-------------------------------+
| PostgreSQL 17  |  |  Python AI & OCR Microservice |
| 13 Core Tables |  |  FastAPI + PyMuPDF + OpenCV   |
| + Audit Trail  |  |  + Tesseract + HF Transformers|
+----------------+  +---------------+---------------+
                                    | Read-only input path / stream
                                    v
                    +-------------------------------+
                    |    Private File Storage       |
                    | storage/documents/<lgu>/<id>  |
                    +-------------------------------+
```

## 3. Roles & Server-Side Access Policy

| Role | Scope & Permissions |
| :--- | :--- |
| `ADMIN` | Full system configuration, user & role management, LGU directory management, document categories, submission requirements, all reports, audit log inspection |
| `DILG_PERSONNEL` | Upload documents, manage authorized office document records, trigger/retry AI analysis, view submissions and monitoring status |
| `REVIEWER` | Inspect original documents alongside OCR/AI outputs, edit metadata, verify/correct AI predictions, add remarks, update review & submission statuses |
| `VIEWER` | Read authorized metadata, dashboards, verified summaries, and export permitted reports (no raw file download or modification rights) |

## 4. Document Processing & Review Lifecycle

1. **Upload & Validation:** Express + Multer accepts `.pdf`, `.docx`, `.jpg`, `.jpeg`, `.png` within `MAX_UPLOAD_SIZE_MB`, verifies both MIME type and binary magic bytes, computes SHA-256 checksum, stores outside web root under a UUID path, creates `documents` + optional `submissions` rows inside a database transaction, and writes an `audit_logs` entry.
2. **AI Analysis Job:** Backend creates an `ai_processing_jobs` record (`QUEUED` -> `PROCESSING`) and calls `ai-service` (`X-Internal-Service-Key`).
3. **OCR & Text Extraction:** `ai-service` extracts text from DOCX (`python-docx`) or digital PDF (`PyMuPDF`), falling back to OpenCV preprocessing (grayscale, denoise, adaptive threshold, deskew) + Tesseract OCR for scanned PDFs/images.
4. **Classification, Metadata & Summary:** Local Hugging Face zero-shot classification (`DeBERTa-v3-small`) + rule-based baseline computes category probabilities and supporting keywords; structured extractor parses title, dates, reporting period, LGU mentions, program names, and reference numbers (`null` if uncertain); grounded summarization populates required fields with `"Not found in document."` where absent.
5. **Human Verification:** Low-confidence results (`< 0.65`) are flagged explicitly. Reviewers verify or override predictions in the Review Workspace; every change generates a `reviews` record and `audit_logs` entry.
