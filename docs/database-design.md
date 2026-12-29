# Database Design & ERD — DILG-AID

## 1. Overview

DILG-AID uses **PostgreSQL 17** managed through **Prisma ORM** (`backend/prisma/schema.prisma`).
Key architectural conventions:
- **UUID Primary Keys** across all core tables.
- **Explicit Foreign Keys & Indexes** on high-frequency filter columns (`lgu_id`, `category_id`, `processing_status`, `review_status`, `submitted_at`, `created_at`).
- **Soft Deletion** (`deleted_at`) on `lgus`, `documents`, and `requirements` to preserve historical compliance references.
- **Document Version History** via `document_versions` alongside versioned `ai_analyses` and `reviews`.
- **Append-Only Audit Trail** via `audit_logs` (never modified or deleted by application routes).
- **Demo Data Isolation** via `is_demo` boolean flags and `[DEMO]` naming prefixes on seeded records.

## 2. Entity Relationship Diagram

```mermaid
erDiagram
    roles ||--o{ users : "assigns role"
    users ||--o{ documents : "uploads"
    users ||--o{ document_versions : "records version"
    users ||--o{ ai_processing_jobs : "requests AI job"
    users ||--o{ ai_analyses : "verifies analysis"
    users ||--o{ requirements : "creates"
    users ||--o{ submissions : "records / updates"
    users ||--o{ reviews : "performs"
    users ||--o{ notifications : "receives"
    users ||--o{ audit_logs : "generates"

    lgus ||--o{ documents : "submits"
    lgus ||--o{ lgu_requirements : "assigned requirement"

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

## 3. Core Tables Summary

1. `roles` — Role catalog (`ADMIN`, `DILG_PERSONNEL`, `REVIEWER`, `VIEWER`) and descriptive capability metadata.
2. `users` — Staff/demo accounts with Argon2id `password_hash`, `is_active`, `is_demo`, and `token_version` for session invalidation.
3. `lgus` — Configurable LGU directory with optional contact fields (access-controlled in API responses) and `is_demo` flag.
4. `document_categories` — Configurable classification categories and keyword cues.
5. `documents` — Document metadata, SHA-256 checksum, private UUID `storage_path`, processing/review statuses, and version counter.
6. `document_versions` — Immutable snapshot history of uploaded file versions and metadata changes.
7. `ai_processing_jobs` — Execution tracking, OCR status, processing duration, retry lineage, and error details.
8. `ai_analyses` — Versioned OCR extracted text, predicted category, confidence score, low-confidence flag, structured summary JSON, extracted metadata JSON, model provenance, and human verification fields.
9. `requirements` — Configurable compliance submission requirements with frequency and deadline.
10. `lgu_requirements` — Join/tracking state per LGU and requirement (`current_status`).
11. `submissions` — Recorded submission links between an LGU requirement and uploaded document(s).
12. `reviews` — Human reviewer decisions, remarks, AI verification status, and edited metadata snapshots.
13. `notifications` — Role- and user-scoped operational notifications.
14. `audit_logs` — Immutable security and activity audit trail.
15. `system_settings` — Key-value runtime configuration (`trackingPrefix`, `aiConfidenceThreshold`, `aiVerificationNotice`).
