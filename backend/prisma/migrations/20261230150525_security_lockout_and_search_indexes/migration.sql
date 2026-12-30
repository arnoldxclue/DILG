-- AlterTable
ALTER TABLE "users" ADD COLUMN     "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "locked_until" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "documents_file_checksum_sha256_idx" ON "documents"("file_checksum_sha256");


-- PostgreSQL Full-Text Search GIN Index over OCR & Extracted Document Text
CREATE INDEX IF NOT EXISTS "ai_analyses_extracted_text_fts_idx" ON "ai_analyses" USING GIN (to_tsvector('english', COALESCE("extracted_text", '')));
