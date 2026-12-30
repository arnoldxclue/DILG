# API Documentation — DILG-AID

Base URL (Local Development): `http://localhost:4000/api`  
Content-Type: `application/json` (except `POST /api/documents/upload` which uses `multipart/form-data`)  
Authentication Header: `Authorization: Bearer <jwt_token>`

All JSON responses follow a standard envelope:
```json
{
  "success": true,
  "message": "...",
  "data": {},
  "meta": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
}
```
Errors return `{ "success": false, "code": "...", "message": "...", "details": [...] }` with standard HTTP codes (`400`, `401`, `403`, `404`, `409`, `413`, `429`, `500`, `503`).

---

## 1. Health & Auth

| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Verifies Express service and PostgreSQL connectivity |
| `POST` | `/api/auth/login` | Public (rate-limited) | Authenticates via email/username + Argon2id password |
| `POST` | `/api/auth/logout` | Authenticated | Increments `tokenVersion` to invalidate issued JWTs |
| `GET` | `/api/auth/me` | Authenticated | Returns active user profile, role, and permissions |
| `POST` | `/api/auth/change-password` | Authenticated | Validates current password, updates hash, rotates JWT |
| `PUT` | `/api/auth/profile` | Authenticated | Updates current user `fullName` and `positionTitle` |

## 2. Dashboard

| Method | Endpoint | Access | Query Filters |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/dashboard/summary` | Authenticated | `dateFrom`, `dateTo`, `lguId`, `categoryId`, `isDemo` |
| `GET` | `/api/dashboard/document-statistics` | Authenticated | Same as above |
| `GET` | `/api/dashboard/submission-statistics` | Authenticated | `lguId`, `isDemo` |

## 3. LGU Management

| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/lgus` | Authenticated | Paginated LGU directory (`contactEmail`/`contactPhone` omitted for `VIEWER`) |
| `GET` | `/api/lgus/:id` | Authenticated | LGU profile, submitted documents, assigned requirements, and history |
| `POST` | `/api/lgus` | `ADMIN` | Register a new LGU |
| `PUT` | `/api/lgus/:id` | `ADMIN` | Update LGU information |
| `DELETE` | `/api/lgus/:id` | `ADMIN` | Soft-archive LGU (`deletedAt`, `INACTIVE`) |

## 4. Document Categories & Settings

| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/categories` | Authenticated | List active/all document categories |
| `POST` | `/api/categories` | `ADMIN` | Create classification category & keyword cues |
| `PUT` | `/api/categories/:id` | `ADMIN` | Update category |
| `DELETE` | `/api/categories/:id` | `ADMIN` | Delete or deactivate if referenced by documents |
| `GET` | `/api/settings` | Authenticated | Retrieve runtime governance settings |
| `PUT` | `/api/settings` | `ADMIN` | Update `trackingPrefix`, `aiConfidenceThreshold`, `aiVerificationNotice` |

## 5. Document Management

| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/documents` | Authenticated | Search & filter documents (`lguId`, `categoryId`, `processingStatus`, `reviewStatus`, `dateFrom`, `dateTo`, `includeArchived`, `isDemo`) |
| `GET` | `/api/documents/search/content` | Authenticated | PostgreSQL full-text OCR search (`?q=...`) with ranked `ts_headline` snippets |
| `POST` | `/api/documents/upload` | `ADMIN`, `DILG_PERSONNEL` | Multipart upload (`file`, max 25 MB, PDF/DOCX/JPG/PNG magic-byte verified, returns duplicate SHA-256 warning if matched) |
| `GET` | `/api/documents/:id` | Authenticated | Full document metadata, latest analyses, jobs, reviews |
| `PUT` | `/api/documents/:id` | `ADMIN`, `DILG_PERSONNEL` | Edit metadata and append `document_versions` snapshot |
| `POST` | `/api/documents/:id/versions` | `ADMIN`, `DILG_PERSONNEL` | Upload revised physical file version (`vNext`), preserving older versions |
| `GET` | `/api/documents/:id/versions/:versionNumber/download` | `ADMIN`, `DILG_PERSONNEL`, `REVIEWER` | Download specific historical file version |
| `GET` | `/api/documents/:id/verify-integrity` | Authenticated | Live SHA-256 disk-vs-DB checksum integrity check (audit logged) |
| `DELETE` | `/api/documents/:id` | `ADMIN` (delete), `ADMIN`/`DILG_PERSONNEL` (`?mode=archive`) | Archive or soft-delete document |
| `GET` | `/api/documents/:id/download` | `ADMIN`, `DILG_PERSONNEL`, `REVIEWER` | Protected binary download (`?inline=1` for preview). Blocked (`403`) for `VIEWER` |
| `GET` | `/api/documents/:id/history` | Authenticated | Combined timeline of versions, AI jobs, analyses, reviews, and audit logs |

## 6. AI Document Intelligence

| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/ai/health` | Authenticated | Checks FastAPI AI/OCR microservice health |
| `GET` | `/api/ai/metrics` | Authenticated | Live human-agreement rate, correction pairs, avg OCR confidence, and latency |
| `POST` | `/api/ai/batch/process` | `ADMIN`, `DILG_PERSONNEL` | Batch processes up to 10 `PENDING`/`FAILED` or selected documents |
| `POST` | `/api/ai/documents/:id/process` | `ADMIN`, `DILG_PERSONNEL` | Runs OCR, classification, metadata extraction, and grounded summary via FastAPI |
| `GET` | `/api/ai/documents/:id/analysis` | Authenticated | Retrieves analysis versions and job attempts |
| `POST` | `/api/ai/documents/:id/retry` | `ADMIN`, `DILG_PERSONNEL` | Re-runs AI analysis linked to prior job |
| `PUT` | `/api/ai/analyses/:id/verify` | `ADMIN`, `REVIEWER` | Marks AI result `VERIFIED`, `CORRECTED`, or `REJECTED` |

### Python AI Microservice Internal Contract (`http://127.0.0.1:8001`)
- `GET /health` — Reports Tesseract, PyMuPDF, OpenCV, and Transformers availability.
- `POST /api/v1/analyze` (Header: `X-Internal-Service-Key`) — Accepts `document_id`, `file_path`, `mime_type`, `categories`, `confidence_threshold`; returns `ocr_status`, `extraction_method`, `page_details` (per-page OCR telemetry), `extracted_text`, `predicted_category_id`, `confidence_score`, `is_low_confidence`, `supporting_evidence`, `structured_summary`, `extracted_metadata`, `model_identifier`, `processing_duration_ms`.

## 7. Compliance Monitoring, Reviews & Reports

| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/requirements` | Authenticated | List configurable submission requirements and LGU stats |
| `GET` | `/api/requirements/matrix` | Authenticated | LGU × Requirement status matrix heatmap & completion rates |
| `POST` | `/api/requirements/check-deadlines` | `ADMIN`, `DILG_PERSONNEL` | Scans upcoming/overdue missing submissions and dispatches idempotent alerts |
| `POST` | `/api/requirements` | `ADMIN` | Create requirement & assign LGUs |
| `PUT` | `/api/requirements/:id` | `ADMIN` | Update requirement or add LGU assignments |
| `DELETE` | `/api/requirements/:id` | `ADMIN` | Soft-archive requirement |
| `GET` | `/api/submissions` | Authenticated | List LGU-requirement assignments, deadlines, and submission statuses |
| `POST` | `/api/submissions` | `ADMIN`, `DILG_PERSONNEL` | Record submission & link uploaded document |
| `PUT` | `/api/submissions/:id/status` | `ADMIN`, `REVIEWER`, `DILG_PERSONNEL` | Transition status (`ACCEPTED`/`REVIEWED`/`NEEDS_REVISION` restricted to `ADMIN`/`REVIEWER`) |
| `GET` | `/api/reviews` | Authenticated | List review queue (`?queueOnly=true`) or review history |
| `POST` | `/api/reviews` | `ADMIN`, `REVIEWER` | Submit human review decision, metadata edits, AI verification, and remarks |
| `PUT` | `/api/reviews/:id` | `ADMIN`, `REVIEWER` | Update review remarks/status |
| `GET` | `/api/reports/documents` | Authenticated | Filtered documents report distinguishing verified vs unverified & demo records |
| `GET` | `/api/reports/submissions` | Authenticated | Filtered LGU submissions & missing requirements report |
| `GET` | `/api/reports/analytics` | Authenticated | AI processing metrics and user activity summary |
| `GET` | `/api/reports/export/pdf` | Authenticated | Downloads filtered PDF report via PDFKit |
| `GET` | `/api/reports/export/excel` | Authenticated | Downloads filtered `.xlsx` workbook via ExcelJS |

## 8. Users, Notifications & Audit Logs

| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/users` & `/api/users/roles` | `ADMIN` | List accounts and role definitions |
| `POST` | `/api/users` | `ADMIN` | Create user with Argon2id password |
| `PUT` | `/api/users/:id` | `ADMIN` | Update user profile, role, or reset password |
| `PUT` | `/api/users/:id/status` | `ADMIN` | Activate/deactivate account |
| `POST` | `/api/users/:id/unlock` | `ADMIN` | Clear brute-force failed-login lockout |
| `GET` | `/api/notifications` | Authenticated | List current user notifications & unread count |
| `PUT` | `/api/notifications/:id/read` & `/read-all` | Authenticated | Mark notification(s) as read |
| `GET` | `/api/audit-logs` | `ADMIN` | Read-only security & activity trail (no modification/deletion routes) |
