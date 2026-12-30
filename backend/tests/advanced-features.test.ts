import fs from "fs/promises";
import path from "path";
import PDFDocument from "pdfkit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { env } from "../src/config/env";
import { prisma } from "../src/config/prisma";

function makePdf(lines: string[]): Promise<Buffer> {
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

describe("Advanced Features: Lockout, Versioning, Integrity, FTS OCR Search, Batch AI, & Matrix", () => {
  const app = createApp();
  const demoPassword = process.env.DEMO_SEED_PASSWORD ?? "DemoPass@2026!";

  let adminToken = "";
  let personnelToken = "";
  let lguId = "";

  let tempUserId = "";
  let doc1Id = "";
  let doc2Id = "";
  const pathsToDelete: string[] = [];

  async function loginAs(identifier: string, password = demoPassword): Promise<string> {
    const res = await request(app).post("/api/auth/login").send({ identifier, password });
    expect(res.status).toBe(200);
    return res.body.data.token as string;
  }

  beforeAll(async () => {
    adminToken = await loginAs("demo_admin");
    personnelToken = await loginAs("demo_personnel");
    const lgu = await prisma.lgu.findFirst({ where: { deletedAt: null } });
    expect(lgu).toBeTruthy();
    lguId = lgu!.id;
  });

  afterAll(async () => {
    for (const id of [doc2Id, doc1Id]) {
      if (id) {
        await prisma.document.delete({ where: { id } }).catch(() => undefined);
      }
    }
    for (const rel of pathsToDelete) {
      await fs.unlink(path.resolve(env.RESOLVED_STORAGE_ROOT, rel)).catch(() => undefined);
    }
    if (tempUserId) {
      await prisma.user.delete({ where: { id: tempUserId } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  });

  it("locks account after 5 failed logins and allows admin unlock", async () => {
    const rolesRes = await request(app)
      .get("/api/users/roles")
      .set("Authorization", `Bearer ${adminToken}`);
    const viewerRole = rolesRes.body.data.find((r: { name: string }) => r.name === "VIEWER");
    const suffix = Date.now();
    const username = `locktest_${suffix}`;
    const createRes = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        email: `${username}@dilg-aid.local`,
        username,
        fullName: "[TEST] Lockout User",
        roleId: viewerRole.id,
        password: "LockPass@2026!",
        isDemo: true
      });
    expect(createRes.status).toBe(201);
    tempUserId = createRes.body.data.id;

    for (let i = 0; i < 4; i += 1) {
      const fail = await request(app).post("/api/auth/login").send({ identifier: username, password: "WrongPassword1!" });
      expect(fail.status).toBe(401);
    }
    const fifth = await request(app).post("/api/auth/login").send({ identifier: username, password: "WrongPassword1!" });
    expect(fifth.status).toBe(423);
    expect(fifth.body.code).toBe("ACCOUNT_LOCKED");

    // Even right password stays locked until admin unlock
    const whileLocked = await request(app).post("/api/auth/login").send({ identifier: username, password: "LockPass@2026!" });
    expect(whileLocked.status).toBe(423);

    const unlockRes = await request(app)
      .post(`/api/users/${tempUserId}/unlock`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(unlockRes.status).toBe(200);

    const afterUnlock = await request(app).post("/api/auth/login").send({ identifier: username, password: "LockPass@2026!" });
    expect(afterUnlock.status).toBe(200);
  });

  it("detects duplicate checksum, supports file revision upload/download, and verifies integrity", async () => {
    const v1Pdf = await makePdf([
      "Subject: [DEMO] Potable Water SubayBAYAN Program Report",
      "Municipality of San Isidro, Iloilo",
      "UniqueKeywordSentinel: IloiloWaterSentinel2026",
      "Program implementation achieved 100% milestone completion."
    ]);

    const up1 = await request(app)
      .post("/api/documents/upload")
      .set("Authorization", `Bearer ${personnelToken}`)
      .field("title", "[TEST-ADV] Water Program Report")
      .field("lguId", lguId)
      .field("isDemo", "true")
      .attach("file", v1Pdf, { filename: "water-v1.pdf", contentType: "application/pdf" });
    expect(up1.status).toBe(201);
    doc1Id = up1.body.data.id;
    const d1 = await prisma.document.findUnique({ where: { id: doc1Id } });
    if (d1?.storagePath) pathsToDelete.push(d1.storagePath);

    // Identical file upload triggers duplicate checksum warning
    const upDup = await request(app)
      .post("/api/documents/upload")
      .set("Authorization", `Bearer ${personnelToken}`)
      .field("title", "[TEST-ADV] Duplicate Water Report")
      .field("lguId", lguId)
      .field("isDemo", "true")
      .attach("file", v1Pdf, { filename: "water-dup.pdf", contentType: "application/pdf" });
    expect(upDup.status).toBe(201);
    doc2Id = upDup.body.data.id;
    expect(upDup.body.data.isDuplicateChecksum).toBe(true);
    expect(upDup.body.data.duplicateMatches.length).toBeGreaterThanOrEqual(1);
    const d2 = await prisma.document.findUnique({ where: { id: doc2Id } });
    if (d2?.storagePath) pathsToDelete.push(d2.storagePath);

    // Upload revised v2 file on doc1
    const v2Pdf = await makePdf([
      "Subject: [DEMO] Revised Potable Water SubayBAYAN Program Report",
      "Municipality of San Isidro, Iloilo",
      "UniqueKeywordSentinel: IloiloWaterSentinel2026",
      "Revised metrics verified for Q4 2026."
    ]);
    const revRes = await request(app)
      .post(`/api/documents/${doc1Id}/versions`)
      .set("Authorization", `Bearer ${personnelToken}`)
      .field("changeSummary", "Updated Q4 figures")
      .attach("file", v2Pdf, { filename: "water-v2.pdf", contentType: "application/pdf" });
    expect(revRes.status).toBe(201);
    expect(revRes.body.data.currentVersion).toBe(2);
    const d1After = await prisma.document.findUnique({ where: { id: doc1Id } });
    if (d1After?.storagePath) pathsToDelete.push(d1After.storagePath);

    // Download historical v1
    const dlV1 = await request(app)
      .get(`/api/documents/${doc1Id}/versions/1/download`)
      .set("Authorization", `Bearer ${personnelToken}`);
    expect(dlV1.status).toBe(200);

    // Live SHA-256 integrity verification on v2
    const integrityRes = await request(app)
      .get(`/api/documents/${doc1Id}/verify-integrity`)
      .set("Authorization", `Bearer ${personnelToken}`);
    expect(integrityRes.status).toBe(200);
    expect(integrityRes.body.data.verified).toBe(true);
  });

  it("runs batch AI processing, PostgreSQL full-text OCR search, AI metrics, matrix, and deadline scanner", async () => {
    const healthRes = await request(app)
      .get("/api/ai/health")
      .set("Authorization", `Bearer ${personnelToken}`);
    if (healthRes.body.data.reachable) {
      const batchRes = await request(app)
        .post("/api/ai/batch/process")
        .set("Authorization", `Bearer ${personnelToken}`)
        .send({ documentIds: [doc1Id] });
      expect(batchRes.status).toBe(200);
      expect(batchRes.body.data.succeededCount).toBe(1);

      const analysisRes = await request(app)
        .get(`/api/ai/documents/${doc1Id}/analysis`)
        .set("Authorization", `Bearer ${personnelToken}`);
      expect(analysisRes.status).toBe(200);
      expect(Array.isArray(analysisRes.body.data.latestAnalysis.supportingEvidence.page_details)).toBe(true);

      // Full-text OCR content search matches word inside PDF body
      const ftsRes = await request(app)
        .get("/api/documents/search/content?q=IloiloWaterSentinel2026")
        .set("Authorization", `Bearer ${personnelToken}`);
      expect(ftsRes.status).toBe(200);
      expect(ftsRes.body.data.some((row: { id: string }) => row.id === doc1Id)).toBe(true);
    }

    const metricsRes = await request(app)
      .get("/api/ai/metrics")
      .set("Authorization", `Bearer ${personnelToken}`);
    expect(metricsRes.status).toBe(200);
    expect(typeof metricsRes.body.data.totalAnalyses).toBe("number");

    const matrixRes = await request(app)
      .get("/api/requirements/matrix")
      .set("Authorization", `Bearer ${personnelToken}`);
    expect(matrixRes.status).toBe(200);
    expect(Array.isArray(matrixRes.body.data.rows)).toBe(true);

    const deadlineRes = await request(app)
      .post("/api/requirements/check-deadlines")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ daysAhead: 60 });
    expect(deadlineRes.status).toBe(200);
  });
});
