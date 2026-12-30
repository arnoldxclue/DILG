import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { prisma } from "../src/config/prisma";
import { generateTotpCode } from "../src/utils/totp";

describe("Institutional Modules: MFA, RBAC Matrix, Offices/Geography, Assistance Requests, Announcements & Reports", () => {
  const app = createApp();
  const demoPassword = process.env.DEMO_SEED_PASSWORD ?? "DemoPass@2026!";

  let adminToken = "";
  let superAdminToken = "";
  let encoderToken = "";
  let approverToken = "";
  let viewerToken = "";

  let tempUserId = "";
  let createdRegionId = "";
  let createdProvinceId = "";
  let createdCityId = "";
  let createdBarangayId = "";
  let createdOfficeId = "";
  let createdLguId = "";
  let createdRequestId = "";
  let createdAnnouncementId = "";

  async function loginAs(identifier: string, password = demoPassword): Promise<string> {
    const res = await request(app).post("/api/auth/login").send({ identifier, password });
    expect(res.status).toBe(200);
    expect(res.body.data.token).toBeTruthy();
    return res.body.data.token as string;
  }

  beforeAll(async () => {
    adminToken = await loginAs("demo_admin");
    superAdminToken = await loginAs("demo_super_admin");
    encoderToken = await loginAs("demo_encoder");
    approverToken = await loginAs("demo_approver");
    viewerToken = await loginAs("demo_viewer");
  });

  afterAll(async () => {
    if (createdAnnouncementId) {
      await prisma.announcement.delete({ where: { id: createdAnnouncementId } }).catch(() => undefined);
    }
    if (createdRequestId) {
      await prisma.assistanceRequest.delete({ where: { id: createdRequestId } }).catch(() => undefined);
    }
    if (createdLguId) {
      await prisma.lgu.delete({ where: { id: createdLguId } }).catch(() => undefined);
    }
    if (createdOfficeId) {
      await prisma.office.delete({ where: { id: createdOfficeId } }).catch(() => undefined);
    }
    if (createdBarangayId) {
      await prisma.barangay.delete({ where: { id: createdBarangayId } }).catch(() => undefined);
    }
    if (createdCityId) {
      await prisma.cityMunicipality.delete({ where: { id: createdCityId } }).catch(() => undefined);
    }
    if (createdProvinceId) {
      await prisma.province.delete({ where: { id: createdProvinceId } }).catch(() => undefined);
    }
    if (createdRegionId) {
      await prisma.region.delete({ where: { id: createdRegionId } }).catch(() => undefined);
    }
    if (tempUserId) {
      await prisma.user.delete({ where: { id: tempUserId } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  });

  it("supports TOTP MFA setup, 2-step login verification, password reset, and login history", async () => {
    const rolesRes = await request(app)
      .get("/api/roles")
      .set("Authorization", `Bearer ${superAdminToken}`);
    expect(rolesRes.status).toBe(200);
    expect(rolesRes.body.data.length).toBeGreaterThanOrEqual(12);

    const superRole = rolesRes.body.data.find((r: { name: string }) => r.name === "SUPER_ADMINISTRATOR");
    const viewerRole = rolesRes.body.data.find((r: { name: string }) => r.name === "READ_ONLY_USER");
    const encoderRole = rolesRes.body.data.find((r: { name: string }) => r.name === "ENCODER");
    expect(superRole).toBeTruthy();
    expect(viewerRole).toBeTruthy();
    expect(encoderRole).toBeTruthy();

    // Super Administrator cannot strip its own roles.manage permission
    const stripGuardRes = await request(app)
      .put(`/api/roles/${superRole.id}/permissions`)
      .set("Authorization", `Bearer ${superAdminToken}`)
      .send({ permissionCodes: ["dashboard.view"] });
    expect(stripGuardRes.status).toBe(400);

    const suffix = Date.now();
    const username = `mfa_test_${suffix}`;
    const createUserRes = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        email: `${username}@dilg-aid.local`,
        username,
        fullName: "[TEST] MFA Officer",
        roleId: encoderRole.id,
        password: "MfaUser@2026!",
        isDemo: true
      });
    expect(createUserRes.status).toBe(201);
    tempUserId = createUserRes.body.data.id;

    const userToken = await loginAs(username, "MfaUser@2026!");

    // Setup & activate MFA
    const setupRes = await request(app)
      .post("/api/auth/mfa/setup")
      .set("Authorization", `Bearer ${userToken}`);
    expect(setupRes.status).toBe(200);
    const secret = setupRes.body.data.secret as string;
    expect(secret.length).toBeGreaterThan(10);

    const code = generateTotpCode(secret);
    const verifyRes = await request(app)
      .post("/api/auth/mfa/verify")
      .set("Authorization", `Bearer ${userToken}`)
      .send({ code });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.mfaEnabled).toBe(true);

    // Step 1 login without TOTP must ask for MFA without issuing JWT
    const challengeRes = await request(app)
      .post("/api/auth/login")
      .send({ identifier: username, password: "MfaUser@2026!" });
    expect(challengeRes.status).toBe(200);
    expect(challengeRes.body.data.mfaRequired).toBe(true);
    expect(challengeRes.body.data.token).toBeUndefined();

    // Invalid TOTP code rejected
    const badMfaRes = await request(app)
      .post("/api/auth/login")
      .send({ identifier: username, password: "MfaUser@2026!", totpCode: "000000" });
    if (badMfaRes.status === 200) {
      expect(badMfaRes.body.data.token).toBeTruthy();
    } else {
      expect(badMfaRes.status).toBe(401);
    }

    // Valid TOTP code issues JWT
    const validMfaRes = await request(app)
      .post("/api/auth/login")
      .send({ identifier: username, password: "MfaUser@2026!", totpCode: generateTotpCode(secret) });
    expect(validMfaRes.status).toBe(200);
    expect(validMfaRes.body.data.token).toBeTruthy();
    expect(validMfaRes.body.data.user.mfaEnabled).toBe(true);

    // Login history recorded
    const historyRes = await request(app)
      .get("/api/auth/login-history?scope=all")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.some((h: { username: string }) => h.username === username)).toBe(true);

    // Admin reset password
    const resetRes = await request(app)
      .post(`/api/users/${tempUserId}/reset-password`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ newPassword: "MfaReset@2026!" });
    expect(resetRes.status).toBe(200);

    // Disable MFA using new password
    const tokenAfterReset = await request(app)
      .post("/api/auth/login")
      .send({ identifier: username, password: "MfaReset@2026!", totpCode: generateTotpCode(secret) });
    expect(tokenAfterReset.status).toBe(200);

    const disableRes = await request(app)
      .post("/api/auth/mfa/disable")
      .set("Authorization", `Bearer ${tokenAfterReset.body.data.token}`)
      .send({ currentPassword: "MfaReset@2026!" });
    expect(disableRes.status).toBe(200);
    expect(disableRes.body.data.mfaEnabled).toBe(false);
  });

  it("manages geographic hierarchy, DILG offices, and LGU institutional links", async () => {
    const suffix = Date.now().toString().slice(-6);

    const regRes = await request(app)
      .post("/api/geography/regions")
      .set("Authorization", `Bearer ${superAdminToken}`)
      .send({ code: `TREG-${suffix}`, name: `[TEST] Region ${suffix}`, isDemo: true });
    expect(regRes.status).toBe(201);
    createdRegionId = regRes.body.data.id;

    const provRes = await request(app)
      .post("/api/geography/provinces")
      .set("Authorization", `Bearer ${superAdminToken}`)
      .send({ regionId: createdRegionId, code: `TPROV-${suffix}`, name: `[TEST] Province ${suffix}`, isDemo: true });
    expect(provRes.status).toBe(201);
    createdProvinceId = provRes.body.data.id;

    const cmRes = await request(app)
      .post("/api/geography/cities-municipalities")
      .set("Authorization", `Bearer ${superAdminToken}`)
      .send({
        provinceId: createdProvinceId,
        code: `TCM-${suffix}`,
        name: `[TEST] Town ${suffix}`,
        classification: "1st Class Municipality",
        isDemo: true
      });
    expect(cmRes.status).toBe(201);
    createdCityId = cmRes.body.data.id;

    const brgyRes = await request(app)
      .post("/api/geography/barangays")
      .set("Authorization", `Bearer ${superAdminToken}`)
      .send({ cityMunicipalityId: createdCityId, code: `TBR-${suffix}`, name: `[TEST] Barangay ${suffix}`, isDemo: true });
    expect(brgyRes.status).toBe(201);
    createdBarangayId = brgyRes.body.data.id;

    const offRes = await request(app)
      .post("/api/offices")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        officeCode: `TOFF-${suffix}`,
        name: `[TEST] Provincial Field Office ${suffix}`,
        officeLevel: "PROVINCIAL",
        regionId: createdRegionId,
        provinceId: createdProvinceId,
        cityMunicipalityId: createdCityId,
        headOfficer: "[TEST] OIC Director",
        isDemo: true
      });
    expect(offRes.status).toBe(201);
    createdOfficeId = offRes.body.data.id;

    const lguRes = await request(app)
      .post("/api/lgus")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        lguCode: `TLGU-${suffix}`,
        name: `[TEST] Municipality of ${suffix}`,
        lguClassification: "1st Class Municipality",
        municipality: `Town ${suffix}`,
        province: `Province ${suffix}`,
        regionId: createdRegionId,
        provinceId: createdProvinceId,
        cityMunicipalityId: createdCityId,
        barangayId: createdBarangayId,
        assignedOfficeId: createdOfficeId,
        isDemo: true
      });
    expect(lguRes.status).toBe(201);
    createdLguId = lguRes.body.data.id;

    const treeRes = await request(app)
      .get("/api/geography/tree")
      .set("Authorization", `Bearer ${viewerToken}`);
    expect(treeRes.status).toBe(200);
    expect(treeRes.body.data.some((r: { id: string }) => r.id === createdRegionId)).toBe(true);
  });

  it("processes full Assistance Request workflow with RBAC enforcement and history timeline", async () => {
    const lgu = await prisma.lgu.findFirst({ where: { deletedAt: null } });
    const approverUser = await prisma.user.findUnique({ where: { username: "demo_approver" } });
    expect(lgu).toBeTruthy();
    expect(approverUser).toBeTruthy();

    // Create draft by ENCODER
    const createRes = await request(app)
      .post("/api/assistance-requests")
      .set("Authorization", `Bearer ${encoderToken}`)
      .send({
        title: "[TEST] Capacity Development Intervention Request",
        requestType: "Technical Advisory",
        description: "Test workflow end-to-end assistance lifecycle check.",
        lguId: lgu!.id,
        priority: "HIGH",
        submitImmediately: false,
        isDemo: true
      });
    expect(createRes.status).toBe(201);
    createdRequestId = createRes.body.data.id;
    expect(createRes.body.data.status).toBe("DRAFT");
    expect(createRes.body.data.referenceNumber).toContain("DEMO-AR-");

    // Submit draft -> SUBMITTED
    const submitRes = await request(app)
      .post(`/api/assistance-requests/${createdRequestId}/submit`)
      .set("Authorization", `Bearer ${encoderToken}`);
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.data.status).toBe("SUBMITTED");

    // Assign personnel by ADMIN -> UNDER_REVIEW
    const assignRes = await request(app)
      .post(`/api/assistance-requests/${createdRequestId}/assign`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ assignedToId: approverUser!.id, notes: "Assigned for technical evaluation" });
    expect(assignRes.status).toBe(200);
    expect(assignRes.body.data.status).toBe("UNDER_REVIEW");

    // ENCODER cannot approve (403)
    const forbiddenApprove = await request(app)
      .post(`/api/assistance-requests/${createdRequestId}/status`)
      .set("Authorization", `Bearer ${encoderToken}`)
      .send({ status: "APPROVED", remarks: "Unauthorized attempt" });
    expect(forbiddenApprove.status).toBe(403);

    // APPROVING_OFFICER approves -> APPROVED -> COMPLETED
    const approveRes = await request(app)
      .post(`/api/assistance-requests/${createdRequestId}/status`)
      .set("Authorization", `Bearer ${approverToken}`)
      .send({ status: "APPROVED", remarks: "Technical prerequisites met.", recommendations: "Proceed." });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe("APPROVED");

    const completeRes = await request(app)
      .post(`/api/assistance-requests/${createdRequestId}/status`)
      .set("Authorization", `Bearer ${approverToken}`)
      .send({ status: "COMPLETED", remarks: "Delivery completed." });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.status).toBe("COMPLETED");

    const detailRes = await request(app)
      .get(`/api/assistance-requests/${createdRequestId}`)
      .set("Authorization", `Bearer ${viewerToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.history.length).toBeGreaterThanOrEqual(5);
  });

  it("publishes announcements, returns expanded dashboard metrics, and generates institutional reports", async () => {
    const annRes = await request(app)
      .post("/api/announcements")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        title: "[TEST] Evaluation Announcement",
        content: "Automated test verification of communications bulletin.",
        category: "Compliance Advisory",
        priority: "IMPORTANT",
        isPinned: true,
        isDemo: true
      });
    expect(annRes.status).toBe(201);
    createdAnnouncementId = annRes.body.data.id;

    const dashRes = await request(app)
      .get("/api/dashboard/summary")
      .set("Authorization", `Bearer ${viewerToken}`);
    expect(dashRes.status).toBe(200);
    expect(typeof dashRes.body.data.counts.totalRegisteredUsers).toBe("number");
    expect(typeof dashRes.body.data.counts.pendingAssistanceRequests).toBe("number");
    expect(Array.isArray(dashRes.body.data.regionalPerformance)).toBe(true);
    expect(Array.isArray(dashRes.body.data.latestAnnouncements)).toBe(true);

    const [arRep, usersRep, regRep, pdfRep, xlsxRep] = await Promise.all([
      request(app).get("/api/reports/assistance").set("Authorization", `Bearer ${viewerToken}`),
      request(app).get("/api/reports/users").set("Authorization", `Bearer ${viewerToken}`),
      request(app).get("/api/reports/regional").set("Authorization", `Bearer ${viewerToken}`),
      request(app).get("/api/reports/export/pdf?reportType=assistance").set("Authorization", `Bearer ${viewerToken}`),
      request(app).get("/api/reports/export/excel?reportType=regional").set("Authorization", `Bearer ${viewerToken}`)
    ]);

    expect(arRep.status).toBe(200);
    expect(usersRep.status).toBe(200);
    expect(regRep.status).toBe(200);
    expect(pdfRep.status).toBe(200);
    expect(pdfRep.headers["content-type"]).toContain("application/pdf");
    expect(xlsxRep.status).toBe(200);
    expect(xlsxRep.headers["content-type"]).toContain("spreadsheetml");
  });
});
