# User Manual — DILG-AID

## 1. System Overview & Roles

**DILG-AID** assists the **DILG Iloilo Provincial Office** in receiving, analyzing, reviewing, and monitoring Local Government Unit (LGU) document submissions.

| Role | Primary Responsibilities |
| :--- | :--- |
| **System Administrator (`ADMIN`)** | Manage user accounts/roles, register/edit LGUs, configure document categories and submission requirements, configure system settings, inspect immutable audit logs, and run all operational modules. |
| **DILG Personnel (`DILG_PERSONNEL`)** | Upload documents, edit metadata, trigger/retry AI OCR & analysis, record LGU submissions, and monitor compliance queues. |
| **Document Reviewer (`REVIEWER`)** | Compare original documents side-by-side with OCR text and AI outputs, verify or correct AI predictions, add remarks, and update review/submission statuses (`Reviewed`, `Needs Revision`, `Accepted`). |
| **Authorized Report Viewer (`VIEWER`)** | View dashboards, permitted LGU/document metadata, verified summaries, and export PDF/Excel reports (raw file downloads and LGU contact details are restricted). |

> [!IMPORTANT]
> **Human-in-the-Loop Policy:** All AI classifications, extracted metadata, and summaries are **suggestions only**. Final verification, acceptance, and compliance determinations remain exclusively with authorized DILG personnel.

## 2. Demo Accounts (Local Testing Only)

When seeded with `npx prisma db seed`, four clearly labeled `[DEMO]` accounts are available with password `DemoPass@2026!`:
- `demo_admin` (Administrator)
- `demo_personnel` (DILG Personnel)
- `demo_reviewer` (Document Reviewer)
- `demo_viewer` (Report Viewer)

All seeded LGUs and requirements carry `[DEMO]` prefixes so demonstration entries are never confused with official DILG Iloilo records.

## 3. Core Workflows

### Uploading & Inspecting a Document
1. Navigate to **Documents** and click **Upload Document**.
2. Select a `.pdf`, `.docx`, `.jpg`, `.jpeg`, or `.png` file (max 25 MB), choose the LGU, enter a title, and optionally pick a category or reporting period.
3. Files are validated by MIME type and binary header signature, stored outside public web directories, and assigned an automatic tracking number (e.g., `DILG-ILO-2026-0001`).
4. Click **Inspect** on any row to preview the PDF/image (authorized roles), download the original file, edit metadata, or review the document version and audit history.

### Running AI Document Intelligence
1. Open **AI Intelligence** and verify the **Local Python AI & OCR Engine** badge shows **Service Reachable**.
2. Select an uploaded document and click **Run AI Analysis**.
3. Review:
   - **Extracted Text** (`PyMuPDF` for digital PDFs, `python-docx` for DOCX, `OpenCV + Tesseract OCR` for scanned PDFs/images).
   - **AI Classification & Evidence** (confidence score, matched keywords, supporting sentences, and low-confidence warnings when below threshold).
   - **Structured 7-Field Summary** (absent items are explicitly marked `"Not found in document."`).
   - **Extracted Metadata** (uncertain fields remain `null`).
4. Click **Retry** if an OCR job failed or settings changed.

### Reviewing & Verifying Documents
1. Open **Document Review** and select an item from the **Review Queue**.
2. Compare the **Original Document** preview against **OCR Text & AI Suggestions**.
3. Edit any metadata fields if needed, choose the **AI Output Verification Status** (`Verified`, `Corrected`, or `Rejected`), select the **Review Status Decision** (`Reviewed`, `Needs Revision`, `Accepted`, `Archived`), enter remarks, and submit. Linked compliance submissions update automatically.

### Compliance Monitoring & Exporting Reports
1. Open **Compliance Monitoring** to view LGU requirement checklists, overdue/due-soon alerts, and missing submissions (`Not Submitted`). Personnel can record submissions linking uploaded documents.
2. Open **Reports & Analytics**, filter by date range, LGU, category, or Official vs. Demo scope, and click **Export PDF**, **Export Excel**, or **Print Layout**.
