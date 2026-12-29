import fs from "fs/promises";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { env } from "../src/config/env";
import { prisma } from "../src/config/prisma";

describe("Phase 4: Auth, RBAC, LGUs, Documents, Notifications, Audit Logs & Dashboard", () => {
  const app = createApp();
  const demoPassword = process.env.DEMO_SEED_PASSWORD ?? "DemoPass@2026!";

  let adminToken = "";
  let personnelToken = "";
  let reviewerToken = "";
  let viewerToken = "";

  let createdLguId = "";
  let createdDocId = "";
  let uploadedRelativePath = "";
  let createdTempUserId = "";

  async function loginAs(identifier: string, password = demoPassword): Promise<string> {
    const res = await request(app).post("/api/auth/login").send({ identifier, password });
    expect(res.status).toBe(200);
    expect(res.body.data.token).toBeTruthy();
    return res.body.data.token as string;
  }

  beforeAll(async () => {
    adminToken = await loginAs("demo_admin");
    personnelToken = await loginAs("demo_personnel");
    reviewerToken = await loginAs("demo_reviewer");
    viewerToken = await loginAs("demo_viewer");
  });

  afterAll(async () => {
    if (createdDocId) {
      await prisma.document.delete({ where: { id: createdDocId } }).catch(() => undefined);
    }
    if (uploadedRelativePath) {
      const fullPath = path.resolve(env.RESOLVED_STORAGE_ROOT, uploadedRelativePath);
      await fs.unlink(fullPath).catch(() => undefined);
    }
    if (createdLguId) {
      await prisma.lgu.delete({ where: { id: createdLguId } }).catch(() => undefined);
    }
    if (createdTempUserId) {
      await prisma.user.delete({ where: { id: createdTempUserId } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  });

  it("enforces authentication and returns profile on /api/auth/me", async () => {
    const unauth = await request(app).get("/api/auth/me");
    expect(unauth.status).toBe(401);

    const me = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${personnelToken}`);
    expect(me.status).toBe(200);
    expect(me.body.data.role.name).toBe("DILG_PERSONNEL");
  });

  it("creates, updates, deactivates, and invalidates sessions on logout for temporary user", async () => {
    const rolesRes = await request(app)
      .get("/api/users/roles")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(rolesRes.status).toBe(200);
    const viewerRole = rolesRes.body.data.find((r: { name: string }) => r.name === "VIEWER");
    expect(viewerRole).toBeTruthy();

    // Non-admin blocked from /api/users
    const forbiddenUsers = await request(app)
      .get("/api/users")
      .set("Authorization", `Bearer ${personnelToken}`);
    expect(forbiddenUsers.status).toBe(403);

    const uniqueSuffix = Date.now();
    const createRes = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        email: `test.user.${uniqueSuffix}@dilg-aid.local`,
        username: `test_user_${uniqueSuffix}`,
        fullName: "[TEST] Temp User",
        roleId: viewerRole.id,
        password: "TestUser@2026!",
        isDemo: true
      });
    expect(createRes.status).toBe(201);
    createdTempUserId = createRes.body.data.id;
    expect(createRes.body.data.passwordHash).toBeUndefined();

    const tempToken = await loginAs(`test_user_${uniqueSuffix}`, "TestUser@2026!");
    const logoutRes = await request(app)
      .post("/api/auth/logout")
      .set("Authorization", `Bearer ${tempToken}`);
    expect(logoutRes.status).toBe(200);

    // Token invalidated immediately after logout
    const afterLogout = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${tempToken}`);
    expect(afterLogout.status).toBe(401);

    // Deactivate user
    const deactivateRes = await request(app)
      .put(`/api/users/${createdTempUserId}/status`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.data.isActive).toBe(false);
  });

  it("manages LGUs and masks contact information from VIEWER role", async () => {
    const code = `TEST-LGU-${Date.now()}`;
    const forbiddenCreate = await request(app)
      .post("/api/lgus")
      .set("Authorization", `Bearer ${personnelToken}`)
      .send({
        lguCode: code,
        name: "[TEST] Municipality",
        municipality: "Testville"
      });
    expect(forbiddenCreate.status).toBe(403);

    const createRes = await request(app)
      .post("/api/lgus")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        lguCode: code,
        name: "[TEST] Municipality of Testville",
        municipality: "Testville",
        province: "Iloilo",
        focalPerson: "[TEST] Focal",
        contactEmail: "focal@testville.local",
        contactPhone: "033-111-2222",
        isDemo: true
      });
    expect(createRes.status).toBe(201);
    createdLguId = createRes.body.data.id;

    const viewerList = await request(app)
      .get(`/api/lgus/${createdLguId}`)
      .set("Authorization", `Bearer ${viewerToken}`);
    expect(viewerList.status).toBe(200);
    expect(viewerList.body.data.contactEmail).toBeNull();
    expect(viewerList.body.data.contactInfoRestricted).toBe(true);

    const personnelView = await request(app)
      .get(`/api/lgus/${createdLguId}`)
      .set("Authorization", `Bearer ${personnelToken}`);
    expect(personnelView.status).toBe(200);
    expect(personnelView.body.data.contactEmail).toBe("focal@testville.local");
  });

  it("rejects spoofed PDF upload and supports valid PDF upload, metadata edit, history, and RBAC downloads", async () => {
    // 1. Spoofed PDF content must fail binary magic-byte verification
    const spoofedRes = await request(app)
      .post("/api/documents/upload")
      .set("Authorization", `Bearer ${personnelToken}`)
      .field("title", "[TEST] Spoofed File")
      .field("lguId", createdLguId)
      .attach("file", Buffer.from("NOT_A_REAL_PDF_PAYLOAD"), {
        filename: "fake.pdf",
        contentType: "application/pdf"
      });
    expect(spoofedRes.status).toBe(400);

    // 2. Valid minimal PDF payload succeeds
    const validPdf = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n");
    const uploadRes = await request(app)
      .post("/api/documents/upload")
      .set("Authorization", `Bearer ${personnelToken}`)
      .field("title", "[TEST] Sample LGU Accomplishment Report")
      .field("lguId", createdLguId)
      .field("reportingPeriod", "Q4 2026")
      .field("isDemo", "true")
      .attach("file", validPdf, {
        filename: "sample-report.pdf",
        contentType: "application/pdf"
      });
    expect(uploadRes.status).toBe(201);
    createdDocId = uploadRes.body.data.id;
    expect(uploadRes.body.data.storagePath).toBeUndefined();
    expect(uploadRes.body.data.trackingNumber).toMatch(/^DILG-ILO-\d{4}-/);

    const dbDoc = await prisma.document.findUnique({ where: { id: createdDocId } });
    uploadedRelativePath = dbDoc?.storagePath ?? "";

    // 3. VIEWER cannot download raw file; REVIEWER & PERSONNEL can
    const viewerDownload = await request(app)
      .get(`/api/documents/${createdDocId}/download`)
      .set("Authorization", `Bearer ${viewerToken}`);
    expect(viewerDownload.status).toBe(403);

    const reviewerDownload = await request(app)
      .get(`/api/documents/${createdDocId}/download`)
      .set("Authorization", `Bearer ${reviewerToken}`);
    expect(reviewerDownload.status).toBe(200);
    expect(reviewerDownload.headers["x-content-type-options"]).toBe("nosniff");

    // 4. Update metadata and verify version history
    const updateRes = await request(app)
      .put(`/api/documents/${createdDocId}`)
      .set("Authorization", `Bearer ${personnelToken}`)
      .send({
        title: "[TEST] Updated Accomplishment Report",
        changeSummary: "Corrected document title"
      });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.currentVersion).toBe(2);

    const historyRes = await request(app)
      .get(`/api/documents/${createdDocId}/history`)
      .set("Authorization", `Bearer ${reviewerToken}`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.versions.length).toBe(2);
  });

  it("enforces audit-log admin restriction, notifications, and live dashboard stats", async () => {
    const nonAdminAudit = await request(app)
      .get("/api/audit-logs")
      .set("Authorization", `Bearer ${reviewerToken}`);
    expect(nonAdminAudit.status).toBe(403);

    const adminAudit = await request(app)
      .get("/api/audit-logs?limit=10")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(adminAudit.status).toBe(200);
    expect(adminAudit.body.data.length).toBeGreaterThan(0);

    const notifRes = await request(app)
      .get("/api/notifications")
      .set("Authorization", `Bearer ${reviewerToken}`);
    expect(notifRes.status).toBe(200);
    expect(typeof notifRes.body.unreadCount).toBe("number");

    const dashSummary = await request(app)
      .get("/api/dashboard/summary")
      .set("Authorization", `Bearer ${viewerToken}`);
    expect(dashSummary.status).toBe(200);
    expect(dashSummary.body.data.counts.totalLgus).toBeGreaterThanOrEqual(4);
    expect(dashSummary.body.data.counts.totalDocuments).toBeGreaterThanOrEqual(1);
  });
});
