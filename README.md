# DILG-AID

**AI-Assisted Document Intelligence and Compliance Monitoring System for DILG Iloilo Provincial Office**

> [!IMPORTANT]
> This is a Computer Science OJT information management system designed to assist authorized DILG personnel with document organization, OCR extraction, AI-assisted classification and summarization, compliance requirement tracking, human review workflows, and reporting. **AI outputs are suggestions only and always require human verification.** Seeded accounts, LGUs, and sample documents are strictly fictional demonstration records labeled `[DEMO]`.

## Core Technology Stack

- **Frontend (`frontend/`)**: React 19, TypeScript, Vite 8, Tailwind CSS v4, shadcn/ui-pattern components (Radix Dialog + CVA), Lucide React, Recharts, React Router, TanStack Query
- **Backend (`backend/`)**: Node.js, Express 5, TypeScript, Prisma ORM, PostgreSQL 17, Argon2id + JWT auth, Zod validation, Multer (with magic-byte binary verification), PDFKit, ExcelJS
- **AI & OCR Service (`ai-service/`)**: Python 3.14, FastAPI, PyMuPDF, OpenCV, Tesseract OCR (`pytesseract`), `python-docx`, Hugging Face `transformers` + PyTorch (with documented rule-based & extractive fallback)
- **Private Storage (`storage/`)**: Outside web root, excluded from git, accessed only via authenticated & RBAC-checked backend streams

## Quick Start (Local Development)

1. Configure `.env` from `.env.example` (ensure PostgreSQL 17 and Tesseract OCR are installed).
2. **Backend & PostgreSQL:**
   ```powershell
   cd backend
   npm install
   npx prisma migrate deploy
   npx prisma db seed
   npm run dev
   ```
3. **Python AI & OCR Microservice:**
   ```powershell
   cd ai-service
   .\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8001
   ```
4. **Frontend:**
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
5. Open `http://localhost:5173`. Demo accounts (local dev only, password `DemoPass@2026!`): `demo_admin`, `demo_personnel`, `demo_reviewer`, `demo_viewer`.

## Documentation

- [System Architecture](docs/system-architecture.md)
- [Database Design & ERD](docs/database-design.md)
- [API Documentation](docs/api-documentation.md)
- [Installation Guide](docs/installation-guide.md)
- [User Manual](docs/user-manual.md)
- [Testing Report](docs/testing-report.md)
