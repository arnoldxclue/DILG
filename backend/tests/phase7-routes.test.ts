import fs from "fs/promises";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { env } from "../src/config/env";
import { prisma } from "../src/config/prisma";

describe("Phase 7: Requirements, Submissions, Document Reviews, and PDF/Excel Reports", () => {
  const app = createApp();
  const demoPassword = process.env.DEMO_SEED_PASSWORD ?? "DemoPass@2026!";

  let adminToken = "";
  let personnelToken = "";
  let reviewerToken = "";
  let viewerToken = "";

  let lguId = "";
  let requirementId = "";
  let docId = "";
  let storedPath = "";

  async function loginAs(identifier: string): Promise<string> {
    const res = await request(app).post("/api/auth/login").send({ identifier, password: demoPassword });
    expect(res.status).toBe(200);
    return res.body.data.token as string;
  }

  beforeAll(async () => {
    adminToken = await loginAs("demo_admin");
    personnelToken = await loginAs("demo_personnel");
    reviewerToken = await loginAs("demo_reviewer");
    viewerToken = await loginAs("demo_viewer");

    const lgu = await prisma.lgu.findFirst({ where: { deletedAt: null } });
    expect(lgu).toBeTruthy();
    lguId = lgu!.id;

    const validPdf = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n");
    const uploadRes = await request(app)
      .post("/api/documents/upload")
      .set("Authorization", `Bearer ${personnelToken}`)
      .field("title", "[TEST-P7] Compliance Submission")
      .field("lguId", lguId)
      .field("isDemo", "true")
      .attach("file", validPdf, { filename: "p7-compliance.pdf", contentType: "application/pdf" });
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
    if (requirementId) {
      await prisma.requirement.delete({ where: { id: requirementId } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  });

  it("creates requirement, records submission, enforces RBAC on status transitions, and completes reviewer decision", async () => {
    const reqCode = `TEST-REQ-${Date.now()}`;
    const createReqRes = await request(app)
      .post("/api/requirements")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        code: reqCode,
        title: "[TEST] Q1 Compliance Requirement",
        dueDate: "2027-02-15",
        lguIds: [lguId],
        isDemo: true
      });
    expect(createReqRes.status).toBe(201);
    requirementId = createReqRes.body.data.id;

    const subsRes = await request(app)
      .get(`/api/submissions?requirementId=${requirementId}`)
      .set("Authorization", `Bearer ${personnelToken}`);
    expect(subsRes.status).toBe(200);
    expect(subsRes.body.data.length).toBe(1);
    const assignmentId = subsRes.body.data[0].id as string;

    // Personnel cannot mark ACCEPTED directly
    const forbiddenSub = await request(app)
      .post("/api/submissions")
      .set("Authorization", `Bearer ${personnelToken}`)
      .send({
        lguRequirementId: assignmentId,
        documentId: docId,
        status: "ACCEPTED"
      });
    expect(forbiddenSub.status).toBe(403);

    // Personnel records SUBMITTED
    const submitRes = await request(app)
      .post("/api/submissions")
      .set("Authorization", `Bearer ${personnelToken}`)
      .send({
        lguRequirementId: assignmentId,
        documentId: docId,
        status: "SUBMITTED",
        remarks: "Submitted test PDF"
      });
    expect(submitRes.status).toBe(201);

    // Reviewer reviews & accepts document, syncing linked submission to ACCEPTED
    const reviewRes = await request(app)
      .post("/api/reviews")
      .set("Authorization", `Bearer ${reviewerToken}`)
      .send({
        documentId: docId,
        newStatus: "ACCEPTED",
        editedMetadataJson: {
          title: "[TEST-P7] Verified Compliance Submission",
          reportingPeriod: "Q1 2027"
        },
        remarks: "Verified and accepted in review workspace."
      });
    expect(reviewRes.status).toBe(201);

    const updatedSubsRes = await request(app)
      .get(`/api/submissions?requirementId=${requirementId}`)
      .set("Authorization", `Bearer ${viewerToken}`);
    expect(updatedSubsRes.status).toBe(200);
    expect(updatedSubsRes.body.data[0].currentStatus).toBe("ACCEPTED");
  });

  it("generates document, submission, analytics JSON reports and valid PDF/Excel exports", async () => {
    const docRep = await request(app)
      .get("/api/reports/documents")
      .set("Authorization", `Bearer ${viewerToken}`);
    expect(docRep.status).toBe(200);
    expect(docRep.body.data.summary.totalDocuments).toBeGreaterThanOrEqual(1);

    const subRep = await request(app)
      .get("/api/reports/submissions")
      .set("Authorization", `Bearer ${viewerToken}`);
    expect(subRep.status).toBe(200);

    const analyticsRep = await request(app)
      .get("/api/reports/analytics")
      .set("Authorization", `Bearer ${viewerToken}`);
    expect(analyticsRep.status).toBe(200);

    const pdfRes = await request(app)
      .get("/api/reports/export/pdf?reportType=documents")
      .set("Authorization", `Bearer ${viewerToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers["content-type"]).toContain("application/pdf");
    expect((pdfRes.body as Buffer).subarray(0, 5).toString("ascii")).toBe("%PDF-");

    const xlsxRes = await request(app)
      .get("/api/reports/export/excel?reportType=submissions")
      .set("Authorization", `Bearer ${viewerToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers["content-type"]).toContain("spreadsheetml.sheet");
    expect((xlsxRes.body as Buffer).subarray(0, 2).toString("ascii")).toBe("PK");
  });
});
