import fs from "fs/promises";
import path from "path";
import PDFDocument from "pdfkit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { env } from "../src/config/env";
import { prisma } from "../src/config/prisma";

function createSamplePdfBuffer(lines: string[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 50 });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    for (const line of lines) {
      doc.fontSize(12).text(line, { paragraphGap: 6 });
    }
    doc.end();
  });
}

describe("Phase 6: AI Service Integration & Verification", () => {
  const app = createApp();
  const demoPassword = process.env.DEMO_SEED_PASSWORD ?? "DemoPass@2026!";

  let personnelToken = "";
  let reviewerToken = "";
  let lguId = "";
  let docId = "";
  let storedPath = "";

  async function loginAs(identifier: string): Promise<string> {
    const res = await request(app).post("/api/auth/login").send({ identifier, password: demoPassword });
    expect(res.status).toBe(200);
    return res.body.data.token as string;
  }

  beforeAll(async () => {
    personnelToken = await loginAs("demo_personnel");
    reviewerToken = await loginAs("demo_reviewer");
    const lgu = await prisma.lgu.findFirst({ where: { deletedAt: null } });
    expect(lgu).toBeTruthy();
    lguId = lgu!.id;

    const pdfBuf = await createSamplePdfBuffer([
      "Subject: [DEMO] Q4 2026 LGU Accomplishment Report",
      "Municipality of San Isidro, Province of Iloilo",
      "Reporting Period: Q4 2026",
      "Date: December 18, 2026",
      "Program: Seal of Good Local Governance",
      "Reference No. AR-2026-88",
      "The Municipality of San Isidro conducted community preparedness activities, completed quarterly accomplishment milestones, and delivered key outputs for Q4 2026."
    ]);

    const uploadRes = await request(app)
      .post("/api/documents/upload")
      .set("Authorization", `Bearer ${personnelToken}`)
      .field("title", "[TEST-AI] Q4 Accomplishment Report")
      .field("lguId", lguId)
      .field("isDemo", "true")
      .attach("file", pdfBuf, { filename: "ai-test-sample.pdf", contentType: "application/pdf" });

    expect(uploadRes.status).toBe(201);
    docId = uploadRes.body.data.id;
    const dbDoc = await prisma.document.findUnique({ where: { id: docId } });
    storedPath = dbDoc?.storagePath ?? "";
  });

  afterAll(async () => {
    if (docId) {
      await prisma.document.delete({ where: { id: docId } }).catch(() => undefined);
    }
    if (storedPath) {
      await fs.unlink(path.resolve(env.RESOLVED_STORAGE_ROOT, storedPath)).catch(() => undefined);
    }
    await prisma.$disconnect();
  });

  it("checks AI service health and processes/retries/verifies document when AI service is reachable", async () => {
    const healthRes = await request(app)
      .get("/api/ai/health")
      .set("Authorization", `Bearer ${personnelToken}`);
    expect(healthRes.status).toBe(200);

    if (!healthRes.body.data.reachable) {
      // If AI service is not running on port 8001 during unit test run, backend must gracefully return 503
      const offlineRes = await request(app)
        .post(`/api/ai/documents/${docId}/process`)
        .set("Authorization", `Bearer ${personnelToken}`);
      expect(offlineRes.status).toBe(503);
      return;
    }

    const procRes = await request(app)
      .post(`/api/ai/documents/${docId}/process`)
      .set("Authorization", `Bearer ${personnelToken}`);
    expect(procRes.status).toBe(201);
    const analysisId = procRes.body.data.analysis.id as string;
    expect(procRes.body.data.analysis.verificationStatus).toBe("SUGGESTED");
    expect(procRes.body.data.analysis.predictedCategoryLabel).toBeTruthy();

    const retryRes = await request(app)
      .post(`/api/ai/documents/${docId}/retry`)
      .set("Authorization", `Bearer ${personnelToken}`);
    expect(retryRes.status).toBe(201);
    expect(retryRes.body.data.job.attemptNumber).toBe(2);

    const retryAnalysisId = retryRes.body.data.analysis.id as string;

    // Personnel cannot verify AI outputs; Reviewer can
    const personnelVerify = await request(app)
      .put(`/api/ai/analyses/${retryAnalysisId}/verify`)
      .set("Authorization", `Bearer ${personnelToken}`)
      .send({ verificationStatus: "VERIFIED" });
    expect(personnelVerify.status).toBe(403);

    const reviewerVerify = await request(app)
      .put(`/api/ai/analyses/${retryAnalysisId}/verify`)
      .set("Authorization", `Bearer ${reviewerToken}`)
      .send({
        verificationStatus: "VERIFIED",
        verificationNotes: "Verified against extracted PDF text."
      });
    expect(reviewerVerify.status).toBe(200);
    expect(reviewerVerify.body.data.verificationStatus).toBe("VERIFIED");
    expect(analysisId).not.toBe(retryAnalysisId);
  });
});
