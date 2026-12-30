# Testing & AI Evaluation Report — DILG-AID

## 1. Test Scope & Methodology

All automated functional, integration, security, and AI pipeline tests were executed locally against live **PostgreSQL 17.12**, **Node.js v24.21.0 / Express 5**, **Python 3.14.7 / FastAPI**, and **Tesseract OCR v5.4.0.20240606** using strictly fictional `[DEMO]` and anonymized synthetic test documents. No real DILG or LGU confidential records were used.

---

## 2. Automated Test Suites

### A. Backend API & Database Integration (`backend/tests/`, Vitest + Supertest)
Executed with live PostgreSQL 17 and live FastAPI AI Service (`http://127.0.0.1:8001`):

| Test Suite | Tests | Result | Verified Coverage |
| :--- | :---: | :---: | :--- |
| `tests/health.test.ts` | 2 | **Passed** | `GET /api/health` PostgreSQL `SELECT 1` connectivity, 404 JSON error formatting |
| `tests/core-api.test.ts` | 5 | **Passed** | JWT/Argon2id login, logout `tokenVersion` invalidation, Admin user CRUD & deactivation, LGU CRUD & `VIEWER` contact masking, spoofed PDF magic-byte rejection (`400`), valid PDF upload, metadata version history (`v2`), RBAC download blocking for `VIEWER` (`403`), admin-only `audit-logs`, notifications, live dashboard summary |
| `tests/ai-routes.test.ts` | 1 | **Passed** | Live backend -> FastAPI `POST /api/ai/documents/:id/process`, `POST /api/ai/documents/:id/retry` (`attemptNumber: 2`), `403` RBAC on verification by `DILG_PERSONNEL`, `200` `VERIFIED` save by `REVIEWER` |
| `tests/phase7-routes.test.ts` | 2 | **Passed** | Requirement creation & LGU assignment, `403` blocking direct `ACCEPTED` submission by `DILG_PERSONNEL`, `SUBMITTED` recording, `REVIEWER` `ACCEPTED` decision syncing linked submission status, JSON reports, valid `%PDF-` export, and valid `.xlsx` (`PK` OOXML) export |
| `tests/advanced-features.test.ts` | 3 | **Passed** | 5-attempt brute-force lockout (`423`) & admin unlock, duplicate SHA-256 detection, file revision upload (`v2`) & v1 download, live SHA-256 disk integrity check, batch AI processing + per-page OCR telemetry, PostgreSQL full-text OCR search (`ts_headline`), AI metrics, compliance matrix heatmap, and deadline scanner |
| `tests/institutional-modules.test.ts` | 4 | **Passed** | TOTP MFA enrollment/verify/login challenge/disable & login history, admin password reset, Super Admin RBAC permission guard, 4-tier Geographic Hierarchy & DILG Offices CRUD + LGU linkage, Assistance Request full workflow (`DRAFT` -> `SUBMITTED` -> `UNDER_REVIEW` -> `APPROVED` -> `COMPLETED`) with `ENCODER` approval block (`403`) & history timeline, Announcements, Dashboard expanded metrics, and PDF/Excel Assistance/User/Regional reports |
| **Total** | **17** | **17 / 17 Passed** | **6 / 6 Test Files Passed** (`tsc --noEmit` also passed with 0 errors) |

### B. Python AI & OCR Microservice (`ai-service/tests/test_ai_pipeline.py`, Pytest)
| Test Case | Result | Verified Coverage |
| :--- | :---: | :--- |
| `test_health_endpoint` | **Passed** | FastAPI `/health` confirms PyMuPDF, OpenCV, and Tesseract availability |
| `test_rejects_missing_internal_key` | **Passed** | Rejects unauthenticated `/api/v1/analyze` requests (`401`) |
| `test_analyzes_digital_pdf_docx_and_scanned_image` | **Passed** | Extracts digital PDF text (`PYMUPDF_TEXT`), DOCX text (`PYTHON_DOCX`), and 2.5°-rotated PNG scan via OpenCV deskewing + Tesseract OCR (`TESSERACT_OCR`); verifies metadata extraction and `"Not found in document."` handling |
| **Total** | **3** | **3 / 3 Passed** (`0` warnings) |

### C. Frontend Static Typecheck & Production Build (`frontend/`)
- `npm run typecheck` (`tsc --noEmit`): **Passed (0 errors)**
- `npm run build` (`tsc -b && vite build`): **Passed** (`2,988` modules transformed with lazy route code-splitting across 16 routes)

---

## 3. AI & OCR Evaluation Results (`ai-service/tests/evaluate_ai.py`)

### Test Dataset & Method
- **Dataset Size:** 10 synthetic anonymized documents generated dynamically inside isolated temp storage (`8` labeled across all 8 configured categories across PDF, DOCX, and normal/2.5°-rotated PNG scans + `1` blank PNG image + `1` ambiguous 6-word PDF).
- **Important Caveat:** Because the 8 labeled samples are synthetic templates constructed with clear category cues rather than real confidential LGU archives, these numbers validate pipeline behavior and relative behavior between modes rather than real-world generalization accuracy. **Office validation on real anonymized DILG documents is required before claiming production accuracy.**

### Measured Classification & Latency Results

| Mode / Model Identifier | Dataset Size | Correct | Measured Accuracy | Avg. Processing Time |
| :--- | :---: | :---: | :---: | :---: |
| **Transformers Enabled** (`typeform/distilbert-base-uncased-mnli` + `Falconsai/text_summarization`) | 8 | 7 / 8 | **87.5%** | `2,733.2 ms` (first cold call `12,486 ms`; warm `868–1,985 ms`) |
| **Rule-Based Keyword Baseline** (`rule-based-keyword-baseline` + `extractive-sentence-scoring`) | 8 | 8 / 8 | **100.0%** | `240.2 ms` (`14–23 ms` PDF/DOCX; `785–1,029 ms` OCR PNG) |

#### Observed Behavior & Limitations
1. **Misclassification & Low-Confidence Calibration:** In Transformer mode, the generic transmittal PNG (`Other`) was predicted as `Resolution` with `18.26%` confidence (`is_low_confidence = true`), and 6 of 8 predictions under 8-way softmax (`multi_label=False`) fell below the `0.65` threshold (`36.3%`–`60.2%`), triggering mandatory low-confidence human review warnings rather than overconfident auto-acceptance.
2. **Unreadable / Blank Document Handling (`blank_scan.png`):** Correctly returned `ocr_status: "FAILED"`, `summary_text: "Not found in document."`, and explicit warning `"Image OCR produced minimal or no readable text (possible blank/very low-quality scan)."`
3. **Low-Confidence Short Text (`ambiguous_short.pdf`):** Correctly produced `confidence: 0.1583`, `is_low_confidence: true`, and `important_observations: "Not found in document."`.
4. **Concurrency Fix Verified During Testing:** Parallel test execution detected a concurrent transaction tracking-number collision (`409`); resolved using PostgreSQL `pg_advisory_xact_lock` in `generateTrackingNumber`, verified across concurrent Vitest suites.
