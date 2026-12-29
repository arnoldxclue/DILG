# Installation Guide — DILG-AID

## 1. Prerequisites

- **Node.js** `20+` (verified on `v24.21.0`) and **npm** (`12.2.3`)
- **Python** `3.11+` (verified on `3.14.7`) with `venv` and `pip`
- **PostgreSQL** `16+` or `17` running locally on port `5432`
- **Tesseract OCR** (`tesseract` binary, verified on `v5.4.0.20240606` via `UB-Mannheim.TesseractOCR`)
- Optional: **Docker Desktop / Docker Compose** (`docker-compose.yml` included for portable containerized deployment)

## 2. Environment Configuration

1. Copy `.env.example` to `.env` at the repository root (and `backend/.env` if running Prisma CLI directly inside `backend/`).
2. Configure:
   - `DATABASE_URL`: PostgreSQL connection string (e.g., `postgresql://dilg_aid_user:<PASSWORD>@localhost:5432/dilg_aid?schema=public`).
   - `JWT_SECRET`: Cryptographically random secret (`>= 32` characters).
   - `AI_SERVICE_INTERNAL_KEY`: Shared secret between `backend` and `ai-service`.
   - `TESSERACT_CMD`: Full path to `tesseract.exe` (Windows default: `C:\Program Files\Tesseract-OCR\tesseract.exe`).
3. Never commit `.env` files or contents inside `storage/` (already excluded in `.gitignore`).

## 3. Database & Backend Setup

```powershell
cd backend
npm install
npx prisma migrate deploy   # or: npx prisma migrate dev
npx prisma db seed          # seeds roles, [DEMO] users, 8 categories, [DEMO] LGUs & requirements
npm run typecheck
npm test
npm run dev                 # listens on http://localhost:4000
```

## 4. Python AI & OCR Service Setup

```powershell
cd ai-service
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
.\.venv\Scripts\python.exe -m pytest tests/
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8001
```

> [!NOTE]
> The first run with `AI_ENABLE_TRANSFORMERS=true` downloads the configured Hugging Face models (`typeform/distilbert-base-uncased-mnli` and `Falconsai/text_summarization`) into your local Hugging Face cache. If running offline or without cached weights, set `AI_ENABLE_TRANSFORMERS=false` to use the documented rule-based keyword classification and extractive summarization baseline.

## 5. Frontend Setup

```powershell
cd frontend
npm install
npm run typecheck
npm run build
npm run dev                 # serves Vite dev server on http://localhost:5173
```

## 6. Post-Install Security Hardening Checklist

1. Replace the default PostgreSQL superuser password if installed unattended.
2. Deactivate or delete `[DEMO]` accounts before deploying in an official office environment, and create real administrator/staff accounts via **User Management**.
3. Configure HTTPS reverse proxy (e.g., Nginx / IIS / Caddy) in front of the frontend and backend in production.
4. Schedule regular `pg_dump` backups of PostgreSQL and encrypted backups of `storage/`.
