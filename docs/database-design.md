# Database Design & ERD — DILG-AID

## 1. Overview

DILG-AID uses **PostgreSQL 17** managed through **Prisma ORM** (`backend/prisma/schema.prisma`).
Key architectural conventions:
- **UUID Primary Keys** across all transactional and directory tables.
- **Explicit Foreign Keys & Indexes** on filter columns (`lgu_id`, `office_id`, `region_id`, `category_id`, `processing_status`, `review_status`, `status`, `priority`, `submitted_at`, `created_at`).
- **Normalized RBAC** via `roles`, `permissions`, `role_permissions`, and `user_roles`.
- **Geographic & Office Hierarchy** via `regions`, `provinces`, `cities_municipalities`, `barangays`, and `offices`.
- **Assistance Request Workflow & Supporting Docs** via `assistance_requests`, `request_documents`, and `assistance_request_histories`.
- **Soft Deletion** (`deleted_at`) on `lgus`, `documents`, and `requirements` to preserve historical compliance references.
- **Document Version History** via `document_versions` alongside versioned `ai_analyses` and `reviews`.
- **Security Monitoring & Append-Only Audit Trail** via `login_histories` and `audit_logs`.
- **Demo Data Isolation** via `is_demo` boolean flags and `[DEMO]` naming prefixes on seeded records.

## 2. Entity Relationship Diagram

```mermaid
erDiagram
    roles ||--o{ users : "primary role"
    roles ||--o{ role_permissions : "grants"
    permissions ||--o{ role_permissions : "assigned to"
    users ||--o{ user_roles : "multi-role"
    roles ||--o{ user_roles : "assigned"

    regions ||--o{ provinces : "contains"
    provinces ||--o{ cities_municipalities : "contains"
    cities_municipalities ||--o{ barangays : "contains"
    regions ||--o{ offices : "jurisdiction"
    provinces ||--o{ offices : "jurisdiction"
    cities_municipalities ||--o{ offices : "jurisdiction"
    offices ||--o{ users : "employs"
    offices ||--o{ lgus : "supervises"
    offices ||--o{ assistance_requests : "handles"

    regions ||--o{ lgus : "located in"
    provinces ||--o{ lgus : "located in"
    cities_municipalities ||--o{ lgus : "located in"
    barangays ||--o{ lgus : "optional barangay"

    users ||--o{ login_histories : "records logins"
    users ||--o{ documents : "uploads"
    users ||--o{ document_versions : "records version"
    users ||--o{ ai_processing_jobs : "requests AI job"
    users ||--o{ ai_analyses : "verifies analysis"
    users ||--o{ requirements : "creates"
    users ||--o{ submissions : "records / updates"
    users ||--o{ reviews : "performs"
    users ||--o{ notifications : "receives"
    users ||--o{ audit_logs : "generates"
    users ||--o{ announcements : "publishes"
    users ||--o{ assistance_requests : "submits / assigned / reviews / approves"
    users ||--o{ assistance_request_histories : "acts on"

    lgus ||--o{ documents : "submits"
    lgus ||--o{ lgu_requirements : "assigned requirement"
    lgus ||--o{ assistance_requests : "requests"

    assistance_requests ||--o{ request_documents : "attaches"
    documents ||--o{ request_documents : "supports"
    assistance_requests ||--o{ assistance_request_histories : "tracks lifecycle"

    document_categories ||--o{ documents : "classifies"
    document_categories ||--o{ ai_analyses : "predicted / verified"
    document_categories ||--o{ requirements : "categorizes"

    documents ||--o{ document_versions : "has versions"
    documents ||--o{ ai_processing_jobs : "runs jobs"
    documents ||--o{ ai_analyses : "produces analyses"
    documents ||--o{ reviews : "receives reviews"
    documents ||--o{ submissions : "fulfills"

    ai_processing_jobs ||--o| ai_analyses : "outputs"
    ai_analyses ||--o{ reviews : "verified in"

    requirements ||--o{ lgu_requirements : "targets LGUs"
    lgu_requirements ||--o{ submissions : "tracks submissions"
```

## 3. Core Tables Summary (27 Relational Models)

1. `roles` — 9 institutional roles (`SUPER_ADMINISTRATOR`, `DILG_ADMINISTRATOR`, `REGIONAL_ADMINISTRATOR`, `PROVINCIAL_ADMINISTRATOR`, `CITY_MUNICIPAL_ADMINISTRATOR`, `ENCODER`, `REVIEWER`, `APPROVING_OFFICER`, `READ_ONLY_USER`) plus 3 compatibility roles (`ADMIN`, `DILG_PERSONNEL`, `VIEWER`).
2. `permissions` & `role_permissions` — Granular capability catalog grouped by module (`dashboard.view`, `users.manage`, `assistance.approve`, `roles.manage`, etc.).
3. `user_roles` — Multi-role assignment link table per user.
4. `users` — Accounts with Argon2id `password_hash`, `mfa_enabled`, `mfa_secret`, `assigned_office_id`, lockout counters, `token_version`, and `is_demo`.
5. `login_histories` — Authentication success/failure and MFA audit records with IP/User-Agent metadata.
6. `regions`, `provinces`, `cities_municipalities`, `barangays` — 4-tier normalized Philippine geographic hierarchy.
7. `offices` — Regional, provincial, and city/municipal DILG field offices linked to geography.
8. `lgus` — Configurable LGU directory linked to geography, `lgu_classification`, `assigned_office_id`, contact masking, and `is_demo`.
9. `assistance_requests`, `request_documents`, `assistance_request_histories` — Full assistance request lifecycle (`DRAFT`, `SUBMITTED`, `UNDER_REVIEW`, `FOR_COMPLIANCE`, `APPROVED`, `REJECTED`, `COMPLETED`), supporting document links, remarks/recommendations, and chronological timelines.
10. `announcements` — Institutional advisories and compliance bulletins with priority and region scope.
11. `document_categories` — Configurable classification categories and keyword cues.
12. `documents` — Document metadata, SHA-256 checksum, private UUID `storage_path`, processing/review statuses, and version counter.
13. `document_versions` — Immutable snapshot history of uploaded file versions and metadata changes.
14. `ai_processing_jobs` — Execution tracking, OCR status, processing duration, retry lineage, and error details.
15. `ai_analyses` — Versioned OCR extracted text (PostgreSQL GIN full-text indexed), predicted category, confidence score, structured summary JSON, extracted metadata JSON, model provenance, and human verification fields.
16. `requirements`, `lgu_requirements`, `submissions` — Configurable compliance submission checklists and tracking records.
17. `reviews` — Human reviewer decisions, remarks, AI verification status, and edited metadata snapshots.
18. `notifications` — Role- and user-scoped operational notifications.
19. `audit_logs` — Immutable security and activity trail.
20. `system_settings` — Runtime configuration (`trackingPrefix`, `assistancePrefix`, `aiConfidenceThreshold`, `aiVerificationNotice`).
