import { Request, Response } from "express";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { Prisma, ReviewStatus, SubmissionStatus } from "@prisma/client";
import { prisma } from "../config/prisma";
import { recordAuditLog } from "../services/auditService";
import { sendSuccess } from "../utils/apiResponse";
import { reportFilterSchema } from "../validators/phase7Validator";

function buildDocFilterWhere(filters: ReturnType<typeof reportFilterSchema.parse>): Prisma.DocumentWhereInput {
  const dateFilter: Prisma.DateTimeFilter = {};
  if (filters.dateFrom) dateFilter.gte = new Date(filters.dateFrom);
  if (filters.dateTo) {
    const end = new Date(filters.dateTo);
    if (/^\d{4}-\d{2}-\d{2}$/.test(filters.dateTo)) {
      end.setUTCHours(23, 59, 59, 999);
    }
    dateFilter.lte = end;
  }

  return {
    deletedAt: null,
    ...(filters.lguId ? { lguId: filters.lguId } : {}),
    ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    ...(filters.isDemo !== undefined ? { isDemo: filters.isDemo === "true" } : {}),
    ...(filters.dateFrom || filters.dateTo ? { submittedAt: dateFilter } : {})
  };
}

async function computeDocumentsReport(filters: ReturnType<typeof reportFilterSchema.parse>) {
  const where = buildDocFilterWhere(filters);
  const docs = await prisma.document.findMany({
    where,
    include: {
      lgu: { select: { name: true, lguCode: true, isDemo: true } },
      category: { select: { name: true } },
      uploadedBy: { select: { fullName: true } },
      aiAnalyses: {
        orderBy: { versionNumber: "desc" },
        take: 1,
        select: { verificationStatus: true, predictedCategoryLabel: true, confidenceScore: true }
      }
    },
    orderBy: { submittedAt: "desc" },
    take: 500
  });

  const byCategoryMap = new Map<string, number>();
  const monthlyMap = new Map<string, number>();
  let reviewedCount = 0;
  let unverifiedCount = 0;
  let demoCount = 0;

  for (const doc of docs) {
    const catName = doc.category?.name ?? "Uncategorized";
    byCategoryMap.set(catName, (byCategoryMap.get(catName) ?? 0) + 1);
    const mKey = doc.submittedAt.toISOString().slice(0, 7);
    monthlyMap.set(mKey, (monthlyMap.get(mKey) ?? 0) + 1);

    if (doc.reviewStatus === ReviewStatus.REVIEWED || doc.reviewStatus === ReviewStatus.ACCEPTED) {
      reviewedCount += 1;
    } else {
      unverifiedCount += 1;
    }
    if (doc.isDemo) demoCount += 1;
  }

  return {
    summary: {
      totalDocuments: docs.length,
      reviewedOrAccepted: reviewedCount,
      draftOrUnverified: unverifiedCount,
      demoRecordsCount: demoCount,
      officialRecordsCount: docs.length - demoCount
    },
    byCategory: Array.from(byCategoryMap.entries()).map(([category, count]) => ({ category, count })),
    monthlyStats: Array.from(monthlyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, count]) => ({ month, count })),
    records: docs.map((d) => ({
      id: d.id,
      trackingNumber: d.trackingNumber,
      title: d.title,
      lguName: d.lgu.name,
      category: d.category?.name ?? "Uncategorized",
      submittedAt: d.submittedAt,
      processingStatus: d.processingStatus,
      reviewStatus: d.reviewStatus,
      verificationLabel:
        d.reviewStatus === ReviewStatus.REVIEWED || d.reviewStatus === ReviewStatus.ACCEPTED
          ? "Verified / Reviewed"
          : "Draft / Pending Review",
      aiVerificationStatus: d.aiAnalyses[0]?.verificationStatus ?? "NONE",
      isDemo: d.isDemo,
      uploadedBy: d.uploadedBy.fullName
    }))
  };
}

async function computeSubmissionsReport(filters: ReturnType<typeof reportFilterSchema.parse>) {
  const where: Prisma.LguRequirementWhereInput = {
    requirement: {
      deletedAt: null,
      ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
      ...(filters.isDemo !== undefined ? { isDemo: filters.isDemo === "true" } : {})
    },
    lgu: {
      deletedAt: null,
      ...(filters.lguId ? { id: filters.lguId } : {}),
      ...(filters.isDemo !== undefined ? { isDemo: filters.isDemo === "true" } : {})
    }
  };

  const assignments = await prisma.lguRequirement.findMany({
    where,
    include: {
      lgu: { select: { id: true, lguCode: true, name: true, isDemo: true } },
      requirement: {
        select: {
          code: true,
          title: true,
          dueDate: true,
          isDemo: true,
          category: { select: { name: true } }
        }
      },
      submissions: {
        orderBy: { submittedAt: "desc" },
        take: 1,
        include: {
          document: { select: { trackingNumber: true, reviewStatus: true } }
        }
      }
    },
    orderBy: [{ requirement: { dueDate: "asc" } }, { lgu: { name: "asc" } }],
    take: 500
  });

  const missingCount = assignments.filter((a) => a.currentStatus === SubmissionStatus.NOT_SUBMITTED).length;
  const acceptedCount = assignments.filter((a) => a.currentStatus === SubmissionStatus.ACCEPTED).length;
  const pendingReviewCount = assignments.filter(
    (a) =>
      a.currentStatus === SubmissionStatus.SUBMITTED ||
      a.currentStatus === SubmissionStatus.FOR_REVIEW ||
      a.currentStatus === SubmissionStatus.PROCESSING
  ).length;

  return {
    summary: {
      totalAssignments: assignments.length,
      missingSubmissions: missingCount,
      pendingOrInReview: pendingReviewCount,
      acceptedSubmissions: acceptedCount
    },
    records: assignments.map((a) => {
      const effectiveDue = a.customDueDate ?? a.requirement.dueDate;
      const latest = a.submissions[0];
      return {
        id: a.id,
        lguCode: a.lgu.lguCode,
        lguName: a.lgu.name,
        requirementCode: a.requirement.code,
        requirementTitle: a.requirement.title,
        category: a.requirement.category?.name ?? "General",
        dueDate: effectiveDue,
        currentStatus: a.currentStatus,
        linkedTrackingNumber: latest?.document?.trackingNumber ?? null,
        isDemo: a.lgu.isDemo || a.requirement.isDemo
      };
    })
  };
}

async function computeAnalyticsReport(filters: ReturnType<typeof reportFilterSchema.parse>) {
  const docWhere = buildDocFilterWhere(filters);
  const [jobs, analyses, users] = await Promise.all([
    prisma.aiProcessingJob.findMany({
      where: { document: docWhere },
      select: { status: true, durationMs: true, ocrStatus: true }
    }),
    prisma.aiAnalysis.findMany({
      where: { document: docWhere },
      select: {
        extractionMethod: true,
        confidenceScore: true,
        isLowConfidence: true,
        verificationStatus: true
      }
    }),
    prisma.user.findMany({
      select: {
        id: true,
        fullName: true,
        isDemo: true,
        role: { select: { name: true } },
        _count: {
          select: {
            uploadedDocuments: true,
            reviews: true,
            auditLogs: true
          }
        }
      },
      orderBy: { fullName: "asc" }
    })
  ]);

  const durations = jobs.map((j) => j.durationMs).filter((d): d is number => typeof d === "number");
  const avgDurationMs = durations.length
    ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
    : 0;

  return {
    processingSummary: {
      totalJobs: jobs.length,
      completedJobs: jobs.filter((j) => j.status === "COMPLETED").length,
      failedJobs: jobs.filter((j) => j.status === "FAILED").length,
      averageDurationMs: avgDurationMs,
      totalAnalyses: analyses.length,
      lowConfidenceCount: analyses.filter((a) => a.isLowConfidence).length,
      verifiedAnalysesCount: analyses.filter(
        (a) => a.verificationStatus === "VERIFIED" || a.verificationStatus === "CORRECTED"
      ).length
    },
    userActivity: users.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      role: u.role.name,
      isDemo: u.isDemo,
      uploadedDocuments: u._count.uploadedDocuments,
      reviewsCompleted: u._count.reviews,
      auditEventsCount: u._count.auditLogs
    }))
  };
}

export async function getDocumentsReport(req: Request, res: Response): Promise<Response> {
  const filters = reportFilterSchema.parse(req.query);
  const data = await computeDocumentsReport(filters);
  return sendSuccess(res, data, "Document report generated");
}

export async function getSubmissionsReport(req: Request, res: Response): Promise<Response> {
  const filters = reportFilterSchema.parse(req.query);
  const data = await computeSubmissionsReport(filters);
  return sendSuccess(res, data, "Submission report generated");
}

export async function getAnalyticsReport(req: Request, res: Response): Promise<Response> {
  const filters = reportFilterSchema.parse(req.query);
  const data = await computeAnalyticsReport(filters);
  return sendSuccess(res, data, "Processing and user activity analytics retrieved");
}

export async function exportPdfReport(req: Request, res: Response): Promise<void> {
  const filters = reportFilterSchema.parse(req.query);
  const generatedAt = new Date().toISOString();

  await recordAuditLog({
    userId: req.user!.id,
    action: "REPORT_EXPORT_PDF",
    entityType: "report",
    details: { reportType: filters.reportType, filters },
    req
  });

  const pdf = new PDFDocument({ size: "A4", margin: 45 });
  const filename = `dilg-aid-${filters.reportType}-report-${generatedAt.slice(0, 10)}.pdf`;

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  pdf.pipe(res);

  // Header
  pdf
    .fillColor("#0f2a4a")
    .fontSize(16)
    .text("DILG-AID — Administrative Report", { align: "left" })
    .fontSize(10)
    .fillColor("#475569")
    .text("AI-Assisted Document Intelligence and Compliance Monitoring System (DILG Iloilo Provincial Office)")
    .text(`Report Type: ${filters.reportType.toUpperCase()} | Generated: ${generatedAt}`)
    .text(`Generated By: ${req.user!.fullName} (${req.user!.role})`)
    .moveDown(0.5);

  pdf
    .fontSize(8.5)
    .fillColor("#92400e")
    .text(
      "NOTICE: Records marked [DEMO] are fictional demonstration entries. Unverified / Draft AI outputs require human validation before official compliance use."
    )
    .moveDown(0.8)
    .fillColor("#0f172a");

  if (filters.reportType === "documents") {
    const report = await computeDocumentsReport(filters);
    pdf
      .fontSize(12)
      .text("Summary Metrics", { underline: true })
      .fontSize(10)
      .text(
        `Total Documents: ${report.summary.totalDocuments} | Reviewed/Accepted: ${report.summary.reviewedOrAccepted} | Draft/Unverified: ${report.summary.draftOrUnverified} | Demo Records: ${report.summary.demoRecordsCount}`
      )
      .moveDown(0.8);

    pdf.fontSize(12).text("Document Records", { underline: true }).moveDown(0.4);
    for (const row of report.records.slice(0, 80)) {
      pdf
        .fontSize(9)
        .text(
          `${row.trackingNumber} ${row.isDemo ? "[DEMO]" : ""} — ${row.title} | LGU: ${row.lguName} | Cat: ${row.category} | Review: ${row.reviewStatus} (${row.verificationLabel})`
        )
        .moveDown(0.25);
    }
  } else if (filters.reportType === "submissions") {
    const report = await computeSubmissionsReport(filters);
    pdf
      .fontSize(12)
      .text("Submission Summary", { underline: true })
      .fontSize(10)
      .text(
        `Total Assigned: ${report.summary.totalAssignments} | Missing: ${report.summary.missingSubmissions} | Pending/In Review: ${report.summary.pendingOrInReview} | Accepted: ${report.summary.acceptedSubmissions}`
      )
      .moveDown(0.8);

    pdf.fontSize(12).text("LGU Requirement Assignments", { underline: true }).moveDown(0.4);
    for (const row of report.records.slice(0, 80)) {
      pdf
        .fontSize(9)
        .text(
          `${row.lguName} | ${row.requirementCode}: ${row.requirementTitle} | Due: ${row.dueDate.toISOString().slice(0, 10)} | Status: ${row.currentStatus}${row.linkedTrackingNumber ? ` (${row.linkedTrackingNumber})` : ""}`
        )
        .moveDown(0.25);
    }
  } else {
    const report = await computeAnalyticsReport(filters);
    pdf
      .fontSize(12)
      .text("AI Processing Metrics", { underline: true })
      .fontSize(10)
      .text(
        `Total Jobs: ${report.processingSummary.totalJobs} | Completed: ${report.processingSummary.completedJobs} | Failed: ${report.processingSummary.failedJobs} | Avg Duration: ${report.processingSummary.averageDurationMs} ms | Verified Analyses: ${report.processingSummary.verifiedAnalysesCount}`
      )
      .moveDown(0.8);

    pdf.fontSize(12).text("User Activity Summary", { underline: true }).moveDown(0.4);
    for (const u of report.userActivity) {
      pdf
        .fontSize(9)
        .text(
          `${u.fullName} (${u.role}) — Uploads: ${u.uploadedDocuments} | Reviews: ${u.reviewsCompleted} | Audit Events: ${u.auditEventsCount}`
        )
        .moveDown(0.25);
    }
  }

  pdf.end();
}

export async function exportExcelReport(req: Request, res: Response): Promise<void> {
  const filters = reportFilterSchema.parse(req.query);
  const generatedAt = new Date().toISOString();

  await recordAuditLog({
    userId: req.user!.id,
    action: "REPORT_EXPORT_EXCEL",
    entityType: "report",
    details: { reportType: filters.reportType, filters },
    req
  });

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "DILG-AID System";
  workbook.created = new Date();

  const summarySheet = workbook.addWorksheet("Summary");
  summarySheet.addRow(["DILG-AID Administrative Export"]);
  summarySheet.addRow(["Report Type", filters.reportType.toUpperCase()]);
  summarySheet.addRow(["Generated At", generatedAt]);
  summarySheet.addRow(["Generated By", `${req.user!.fullName} (${req.user!.role})`]);
  summarySheet.addRow([
    "Governance Notice",
    "Records marked [DEMO] are fictional demonstration entries. Unverified AI suggestions require human confirmation."
  ]);
  summarySheet.getRow(1).font = { bold: true, size: 14 };

  if (filters.reportType === "documents") {
    const report = await computeDocumentsReport(filters);
    summarySheet.addRow([]);
    summarySheet.addRow(["Total Documents", report.summary.totalDocuments]);
    summarySheet.addRow(["Reviewed / Accepted", report.summary.reviewedOrAccepted]);
    summarySheet.addRow(["Draft / Unverified", report.summary.draftOrUnverified]);

    const sheet = workbook.addWorksheet("Documents");
    sheet.columns = [
      { header: "Tracking #", key: "trackingNumber", width: 20 },
      { header: "Demo", key: "isDemo", width: 10 },
      { header: "Title", key: "title", width: 36 },
      { header: "LGU", key: "lguName", width: 28 },
      { header: "Category", key: "category", width: 22 },
      { header: "Processing Status", key: "processingStatus", width: 18 },
      { header: "Review Status", key: "reviewStatus", width: 18 },
      { header: "Verification State", key: "verificationLabel", width: 22 },
      { header: "Submitted At", key: "submittedAt", width: 22 }
    ];
    sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F2A4A" } };
    for (const r of report.records) {
      sheet.addRow({
        ...r,
        isDemo: r.isDemo ? "[DEMO]" : "Official",
        submittedAt: r.submittedAt.toISOString()
      });
    }
  } else if (filters.reportType === "submissions") {
    const report = await computeSubmissionsReport(filters);
    summarySheet.addRow([]);
    summarySheet.addRow(["Total Assignments", report.summary.totalAssignments]);
    summarySheet.addRow(["Missing Submissions", report.summary.missingSubmissions]);
    summarySheet.addRow(["Accepted Submissions", report.summary.acceptedSubmissions]);

    const sheet = workbook.addWorksheet("Submissions");
    sheet.columns = [
      { header: "LGU Code", key: "lguCode", width: 16 },
      { header: "LGU Name", key: "lguName", width: 28 },
      { header: "Requirement Code", key: "requirementCode", width: 22 },
      { header: "Requirement Title", key: "requirementTitle", width: 34 },
      { header: "Due Date", key: "dueDate", width: 16 },
      { header: "Status", key: "currentStatus", width: 18 },
      { header: "Linked Document", key: "linkedTrackingNumber", width: 20 },
      { header: "Demo", key: "isDemo", width: 10 }
    ];
    sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F2A4A" } };
    for (const r of report.records) {
      sheet.addRow({
        ...r,
        dueDate: r.dueDate.toISOString().slice(0, 10),
        linkedTrackingNumber: r.linkedTrackingNumber ?? "—",
        isDemo: r.isDemo ? "[DEMO]" : "Official"
      });
    }
  } else {
    const report = await computeAnalyticsReport(filters);
    summarySheet.addRow([]);
    summarySheet.addRow(["Total AI Jobs", report.processingSummary.totalJobs]);
    summarySheet.addRow(["Completed Jobs", report.processingSummary.completedJobs]);
    summarySheet.addRow(["Average Duration (ms)", report.processingSummary.averageDurationMs]);

    const sheet = workbook.addWorksheet("User Activity");
    sheet.columns = [
      { header: "User", key: "fullName", width: 28 },
      { header: "Role", key: "role", width: 18 },
      { header: "Demo", key: "isDemo", width: 10 },
      { header: "Uploaded Documents", key: "uploadedDocuments", width: 20 },
      { header: "Reviews Completed", key: "reviewsCompleted", width: 20 },
      { header: "Audit Events", key: "auditEventsCount", width: 16 }
    ];
    sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F2A4A" } };
    for (const u of report.userActivity) {
      sheet.addRow({
        ...u,
        isDemo: u.isDemo ? "[DEMO]" : "Official"
      });
    }
  }

  const filename = `dilg-aid-${filters.reportType}-report-${generatedAt.slice(0, 10)}.xlsx`;
  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");

  await workbook.xlsx.write(res);
  res.end();
}
