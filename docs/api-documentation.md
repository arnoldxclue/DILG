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
Errors return `{ "success": false, "code": "...", "message": "...", "details": [...] }` with standard HTTP codes (`400`, `401`, `403`, `404`, `409`, `413`, `423`, `429`, `500`, `503`).

---

## 1. Health, Auth, MFA & Login History

| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Verifies Express service and PostgreSQL connectivity |
| `POST` | `/api/auth/login` | Public (rate-limited) | Authenticates via email/username + Argon2id password; returns `{ mfaRequired: true }` when TOTP MFA is active until `totpCode` is submitted |
| `POST` | `/api/auth/logout` | Authenticated | Increments `tokenVersion` to invalidate issued JWTs |
| `GET` | `/api/auth/me` | Authenticated | Returns active user profile, assigned office, roles, and resolved permission codes |
| `POST` | `/api/auth/change-password` | Authenticated | Validates current password, updates hash, rotates JWT |
| `PUT` | `/api/auth/profile` | Authenticated | Updates current user `fullName` and `positionTitle` |
| `POST` | `/api/auth/mfa/setup` | Authenticated | Generates RFC 6238 Base32 secret & `otpauth://` provisioning URI |
| `POST` | `/api/auth/mfa/verify` | Authenticated | Confirms 6-digit authenticator code and enables MFA on account |
| `POST` | `/api/auth/mfa/disable` | Authenticated | Verifies password/code and disables MFA on account |
| `GET` | `/api/auth/login-history` | Authenticated (`scope=all` Admin/Audit) | Paginated sign-in attempts, MFA usage, IP, and failure reasons |

## 2. Dashboard

| Method | Endpoint | Access | Query Filters |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/dashboard/summary` | Authenticated | `dateFrom`, `dateTo`, `lguId`, `categoryId`, `isDemo`; returns KPIs (users, LGUs, offices, documents, assistance requests), monthly trends, regional performance, pending approvals, latest announcements, and recent activities |
| `GET` | `/api/dashboard/document-statistics` | Authenticated | Same as above |
| `GET` | `/api/dashboard/submission-statistics` | Authenticated | `lguId`, `isDemo` |

## 3. Roles, Permissions, Geography & Offices

| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/roles` & `/api/roles/permissions` | `roles.view` / `users.view` | Lists institutional roles, permission counts, and full permission catalog |
| `PUT` | `/api/roles/:id/permissions` | `roles.manage` | Replaces role-permission assignments transactionally (`SUPER_ADMINISTRATOR` preserves `roles.manage`) |
| `GET` | `/api/roles/users/assignments` | `users.view` / `roles.view` | Lists user office assignments and multi-role bindings |
| `PUT` | `/api/roles/users/:id/assignments` | `users.manage` / `roles.manage` | Updates user `assignedOfficeId` and `additionalRoleIds` |
| `GET` | `/api/geography/tree` | Authenticated | Cascading Regions -> Provinces -> Cities/Municipalities -> Barangays tree |
| `GET/POST` | `/api/geography/regions`, `/provinces`, `/cities-municipalities`, `/barangays` | Authenticated (`POST` `geography.manage`) | Browse and maintain Philippine geographic directory hierarchy |
| `GET` | `/api/offices` & `/api/offices/:id` | Authenticated | Search and inspect Regional, Provincial, and City/Municipal DILG offices |
| `POST/PUT/DELETE` | `/api/offices` & `/api/offices/:id` | `offices.manage` | Register, update, or deactivate institutional office records |

## 4. LGU Management

| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/lgus` | Authenticated | Paginated LGU directory filterable by `municipality`, `regionId`, `provinceId`, `assignedOfficeId`, `status`, `isDemo` (`contactEmail`/`contactPhone` masked for Read-Only/Viewer) |
| `GET` | `/api/lgus/:id` | Authenticated | LGU profile, hierarchy links, assigned office, submitted documents, requirements, and history |
| `POST` | `/api/lgus` | Admin Tier | Register a new LGU with classification, hierarchy IDs, and office link |
| `PUT` | `/api/lgus/:id` | Admin Tier | Update LGU information |
| `DELETE` | `/api/lgus/:id` | Admin Tier | Soft-archive LGU (`deletedAt`, `INACTIVE`) |

## 5. Assistance Request Management

| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/assistance-requests` | Authenticated | Paginated queue filterable by `status`, `priority`, `lguId`, `officeId`, `assignedToId`, `isDemo`, `search` |
| `GET` | `/api/assistance-requests/:id` | Authenticated | Full request metadata, linked supporting documents, and chronological activity timeline |
| `POST` | `/api/assistance-requests` | `assistance.create` | Creates Draft or Submitted request with auto-generated `referenceNumber` (`DILG-AR-YYYY-NNNN` / `DEMO-AR-...`) |
| `PUT` | `/api/assistance-requests/:id` | `assistance.create` / `assistance.review` | Edits request fields while not finalized |
| `POST` | `/api/assistance-requests/:id/submit` | `assistance.create` | Transitions `DRAFT` or `FOR_COMPLIANCE` -> `SUBMITTED` |
| `POST` | `/api/assistance-requests/:id/assign` | `assistance.assign` | Assigns processing personnel and transitions `SUBMITTED` -> `UNDER_REVIEW` |
| `POST` | `/api/assistance-requests/:id/status` | `assistance.review` (`assistance.approve` for `APPROVED`/`REJECTED`/`COMPLETED`) | Updates workflow status with remarks and recommendations, recording immutable timeline entries |
| `POST/DELETE` | `/api/assistance-requests/:id/documents` | `assistance.create` | Attaches or unlinks supporting repository documents (`request_documents`) |

## 6. Communications & Announcements

| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/announcements` | Authenticated | Pinned-first bulletin list filterable by category, priority, target region, and active status |
| `POST/PUT/DELETE` | `/api/announcements` & `/:id` | `communications.manage` | Publish advisories (notifies active users), pin/unpin, or archive bulletins |

## 7. Document Categories & Settings

| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/categories` | Authenticated | List active/all document categories |
| `POST/PUT/DELETE` | `/api/categories` & `/:id` | Admin Tier | Manage classification categories & keyword cues |
| `GET` | `/api/settings` | Authenticated | Retrieve runtime governance settings |
| `PUT` | `/api/settings` | Admin Tier | Update `trackingPrefix`, `assistancePrefix`, `aiConfidenceThreshold`, `aiVerificationNotice` |

## 8. Document Management & AI Intelligence

| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/documents` & `/search/content` | Authenticated | Search & filter documents or run PostgreSQL full-text OCR search (`?q=...`) |
| `POST` | `/api/documents/upload` & `/:id/versions` | Admin, DILG Personnel, Encoder | Multipart upload (PDF/DOCX/JPG/PNG magic-byte verified, SHA-256 deduplication check) |
| `GET/PUT/DELETE` | `/api/documents/:id` & `/:id/download` & `/:id/history` & `/:id/verify-integrity` | Role-scoped | Metadata, protected download (blocked for Read-Only/Viewer), history, checksum verification |
| `GET/POST/PUT` | `/api/ai/health`, `/metrics`, `/batch/process`, `/documents/:id/process`, `/analysis`, `/retry`, `/analyses/:id/verify` | Role-scoped | OCR extraction, classification, grounded summary, retry queue, human verification |

### Python AI Microservice Internal Contract (`http://127.0.0.1:8001`)
- `GET /health` — Reports Tesseract, PyMuPDF, OpenCV, and Transformers availability.
- `POST /api/v1/analyze` (Header: `X-Internal-Service-Key`) — Accepts `document_id`, `file_path`, `mime_type`, `categories`, `confidence_threshold`.

## 9. Compliance Monitoring, Reviews & Reports

| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET/POST/PUT/DELETE` | `/api/requirements` & `/matrix` & `/check-deadlines` | Role-scoped | Configurable checklists, LGU heatmap matrix, and deadline alerts |
| `GET/POST/PUT` | `/api/submissions` & `/api/reviews` | Role-scoped | Record submissions and perform reviewer decisions |
| `GET` | `/api/reports/documents`, `/submissions`, `/assistance`, `/users`, `/regional`, `/analytics` | Authenticated | Live database report datasets across all institutional entities |
| `GET` | `/api/reports/export/pdf` & `/export/excel` | Authenticated | Generates GovPH-style PDF (`PDFKit`) or `.xlsx` (`ExcelJS`) export for any `reportType` |

## 10. Users, Notifications & Audit Logs

| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET/POST/PUT` | `/api/users`, `/api/users/roles`, `/api/users/:id/status`, `/unlock`, `/reset-password` | Admin Tier | User lifecycle, password resets, status updates, and brute-force lockout recovery |
| `GET/PUT` | `/api/notifications`, `/:id/read`, `/read-all` | Authenticated | Notification inbox & header badge count |
| `GET` | `/api/audit-logs` | Admin Tier | Read-only security & activity trail (no modification/deletion routes) |
