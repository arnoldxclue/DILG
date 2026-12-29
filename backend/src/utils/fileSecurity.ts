import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { env } from "../config/env";
import { badRequest } from "./apiError";

export interface AllowedFileSpec {
  extension: string;
  mimeTypes: string[];
}

const ALLOWED_FILE_SPECS: AllowedFileSpec[] = [
  { extension: ".pdf", mimeTypes: ["application/pdf"] },
  {
    extension: ".docx",
    mimeTypes: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"]
  },
  { extension: ".jpg", mimeTypes: ["image/jpeg"] },
  { extension: ".jpeg", mimeTypes: ["image/jpeg"] },
  { extension: ".png", mimeTypes: ["image/png"] }
];

const EXTENSION_CANONICAL_MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png"
};

function hasMagicSignature(extension: string, buffer: Buffer): boolean {
  if (buffer.length < 8) return false;

  switch (extension) {
    case ".pdf":
      return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
    case ".png":
      return (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    case ".jpg":
    case ".jpeg":
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case ".docx": {
      const isZipHeader =
        buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04;
      if (!isZipHeader) return false;
      const content = buffer.toString("latin1");
      return content.includes("[Content_Types].xml") && content.includes("word/");
    }
    default:
      return false;
  }
}

export function validateUploadedFile(file: Express.Multer.File): {
  extension: string;
  canonicalMimeType: string;
  sha256: string;
} {
  if (!file || !file.buffer || file.size === 0) {
    throw badRequest("Uploaded file is empty or missing");
  }

  const ext = path.extname(file.originalname).toLowerCase();
  const spec = ALLOWED_FILE_SPECS.find((item) => item.extension === ext);
  if (!spec) {
    throw badRequest("Unsupported file type. Allowed types: PDF, DOCX, JPG, JPEG, PNG");
  }

  const normalizedMime = file.mimetype.toLowerCase();
  if (!spec.mimeTypes.includes(normalizedMime) && normalizedMime !== "application/octet-stream") {
    throw badRequest(`MIME type '${file.mimetype}' does not match extension '${ext}'`);
  }

  if (!hasMagicSignature(ext, file.buffer)) {
    throw badRequest(
      `File content failed binary signature verification for '${ext}'. Upload rejected for security.`
    );
  }

  const sha256 = crypto.createHash("sha256").update(file.buffer).digest("hex");
  return {
    extension: ext,
    canonicalMimeType: EXTENSION_CANONICAL_MIME[ext],
    sha256
  };
}

export function resolveSafeStoragePath(relativeStoragePath: string): string {
  const storageRoot = path.resolve(env.RESOLVED_STORAGE_ROOT);
  const candidate = path.resolve(storageRoot, relativeStoragePath);
  if (candidate !== storageRoot && !candidate.startsWith(storageRoot + path.sep)) {
    throw badRequest("Invalid storage path rejected (path traversal check)");
  }
  return candidate;
}

export async function savePrivateDocumentFile(
  lguId: string,
  extension: string,
  buffer: Buffer
): Promise<{ storedFileName: string; relativeStoragePath: string; absolutePath: string }> {
  const safeLguSegment = lguId.replace(/[^a-zA-Z0-9-]/g, "");
  const storedFileName = `${crypto.randomUUID()}${extension}`;
  const relativeStoragePath = path.posix.join("documents", safeLguSegment, storedFileName);
  const absolutePath = resolveSafeStoragePath(relativeStoragePath);

  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.writeFile(absolutePath, buffer);

  return { storedFileName, relativeStoragePath, absolutePath };
}
