import { Request, Response } from "express";
import {
  AssistanceStatus,
  LguStatus,
  Prisma,
  ProcessingStatus,
  ReviewStatus,
  SubmissionStatus
} from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { isAdminTierRole } from "../middleware/auth";
import { sendSuccess } from "../utils/apiResponse";

const dashboardFilterSchema = z.object({
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  lguId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  isDemo: z.enum(["true", "false"]).optional()
});

function buildDocumentWhere(filters: z.infer<typeof dashboardFilterSchema>): Prisma.DocumentWhereInput {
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

export async function getDashboardSummary(req: Request, res: Response): Promise<Response> {
  const filters = dashboardFilterSchema.parse(req.query);
  const docWhere = buildDocumentWhere(filters);
  const lguWhere: Prisma.LguWhereInput = {
    deletedAt: null,
    status: LguStatus.ACTIVE,
    ...(filters.isDemo !== undefined ? { isDemo: filters.isDemo === "true" } : {})
  };
  const assistanceWhere: Prisma.AssistanceRequestWhereInput = {
    ...(filters.lguId ? { lguId: filters.lguId } : {}),
    ...(filters.isDemo !== undefined ? { isDemo: filters.isDemo === "true" } : {})
  };

  const [
    totalDocuments,
    totalLgus,
    aiProcessedDocuments,
    pendingReviews,
    reviewedDocuments,
    missingSubmissions,
    totalRegisteredUsers,
    activePersonnel,
    totalOffices,
    pendingAssistanceRequests,
    approvedRequests,
    completedTransactions,
    recentUploads,
    recentActivitiesRaw,
    pendingApprovalList,
    latestAnnouncements,
    assistanceByStatusRaw,
    assistanceTimelineRaw,
    regionsRaw
  ] = await Promise.all([
    prisma.document.count({ where: docWhere }),
    prisma.lgu.count({ where: lguWhere }),
    prisma.document.count({
      where: { ...docWhere, processingStatus: ProcessingStatus.COMPLETED }
    }),
    prisma.document.count({
      where: {
        ...docWhere,
        reviewStatus: { in: [ReviewStatus.FOR_REVIEW, ReviewStatus.NEEDS_REVISION] }
      }
    }),
    prisma.document.count({
      where: {
        ...docWhere,
        reviewStatus: { in: [ReviewStatus.REVIEWED, ReviewStatus.ACCEPTED] }
      }
    }),
    prisma.lguRequirement.count({
      where: {
        currentStatus: SubmissionStatus.NOT_SUBMITTED,
        ...(filters.lguId ? { lguId: filters.lguId } : {}),
        ...(filters.isDemo !== undefined ? { lgu: { isDemo: filters.isDemo === "true" } } : {})
      }
    }),
    prisma.user.count({
      where: filters.isDemo !== undefined ? { isDemo: filters.isDemo === "true" } : undefined
    }),
    prisma.user.count({
      where: {
        isActive: true,
        ...(filters.isDemo !== undefined ? { isDemo: filters.isDemo === "true" } : {})
      }
    }),
    prisma.office.count({
      where: {
        isActive: true,
        ...(filters.isDemo !== undefined ? { isDemo: filters.isDemo === "true" } : {})
      }
    }),
    prisma.assistanceRequest.count({
      where: {
        ...assistanceWhere,
        status: {
          in: [
            AssistanceStatus.DRAFT,
            AssistanceStatus.SUBMITTED,
            AssistanceStatus.UNDER_REVIEW,
            AssistanceStatus.FOR_COMPLIANCE
          ]
        }
      }
    }),
    prisma.assistanceRequest.count({
      where: { ...assistanceWhere, status: AssistanceStatus.APPROVED }
    }),
    prisma.assistanceRequest.count({
      where: { ...assistanceWhere, status: AssistanceStatus.COMPLETED }
    }),
    prisma.document.findMany({
      where: docWhere,
      orderBy: { submittedAt: "desc" },
      take: 6,
      select: {
        id: true,
        trackingNumber: true,
        title: true,
        submittedAt: true,
        processingStatus: true,
        reviewStatus: true,
        isDemo: true,
        lgu: { select: { id: true, name: true, isDemo: true } },
        category: { select: { id: true, name: true } }
      }
    }),
    prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 8,
      include: {
        user: { select: { id: true, fullName: true, role: { select: { name: true } } } }
      }
    }),
    prisma.assistanceRequest.findMany({
      where: {
        ...assistanceWhere,
        status: {
          in: [AssistanceStatus.SUBMITTED, AssistanceStatus.UNDER_REVIEW, AssistanceStatus.FOR_COMPLIANCE]
        }
      },
      orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
      take: 6,
      select: {
        id: true,
        referenceNumber: true,
        title: true,
        requestType: true,
        status: true,
        priority: true,
        createdAt: true,
        isDemo: true,
        lgu: { select: { id: true, name: true, isDemo: true } },
        assignedTo: { select: { id: true, fullName: true } }
      }
    }),
    prisma.announcement.findMany({
      where: {
        isActive: true,
        ...(filters.isDemo !== undefined ? { isDemo: filters.isDemo === "true" } : {})
      },
      orderBy: [{ isPinned: "desc" }, { publishedAt: "desc" }],
      take: 5,
      select: {
        id: true,
        title: true,
        content: true,
        category: true,
        priority: true,
        isPinned: true,
        isDemo: true,
        publishedAt: true,
        publishedBy: { select: { fullName: true } }
      }
    }),
    prisma.assistanceRequest.groupBy({
      by: ["status"],
      where: assistanceWhere,
      _count: { _all: true }
    }),
    prisma.assistanceRequest.findMany({
      where: assistanceWhere,
      select: { createdAt: true, status: true }
    }),
    prisma.region.findMany({
      where: filters.isDemo !== undefined ? { isDemo: filters.isDemo === "true" } : undefined,
      include: {
        lgus: {
          where: { deletedAt: null },
          select: {
            id: true,
            _count: {
              select: {
                documents: { where: { deletedAt: null } },
                assistanceRequests: true
              }
            },
            assistanceRequests: {
              where: { status: { in: [AssistanceStatus.APPROVED, AssistanceStatus.COMPLETED] } },
              select: { id: true }
            }
          }
        },
        _count: { select: { offices: true } }
      },
      orderBy: { name: "asc" }
    })
  ]);

  const isPrivilegedAuditViewer = isAdminTierRole(req.user!.role);
  const recentActivities = recentActivitiesRaw.map((entry) => ({
    id: entry.id,
    action: entry.action,
    entityType: entry.entityType,
    createdAt: entry.createdAt,
    actorName: entry.user?.fullName ?? "System",
    ...(isPrivilegedAuditViewer ? { entityId: entry.entityId, detailsJson: entry.detailsJson } : {})
  }));

  const assistanceStatusDistribution = assistanceByStatusRaw.map((row) => ({
    status: row.status,
    count: row._count._all
  }));

  const trendMap = new Map<string, { month: string; total: number; approvedOrCompleted: number }>();
  for (const row of assistanceTimelineRaw) {
    const month = row.createdAt.toISOString().slice(0, 7);
    const current = trendMap.get(month) ?? { month, total: 0, approvedOrCompleted: 0 };
    current.total += 1;
    if (row.status === AssistanceStatus.APPROVED || row.status === AssistanceStatus.COMPLETED) {
      current.approvedOrCompleted += 1;
    }
    trendMap.set(month, current);
  }
  const assistanceMonthlyTrends = Array.from(trendMap.values()).sort((a, b) =>
    a.month.localeCompare(b.month)
  );

  const regionalPerformance = regionsRaw.map((region) => {
    const lguCount = region.lgus.length;
    const documentCount = region.lgus.reduce((sum, l) => sum + l._count.documents, 0);
    const assistanceCount = region.lgus.reduce((sum, l) => sum + l._count.assistanceRequests, 0);
    const approvedAssistanceCount = region.lgus.reduce(
      (sum, l) => sum + l.assistanceRequests.length,
      0
    );
    return {
      regionId: region.id,
      regionCode: region.code,
      regionName: region.name,
      isDemo: region.isDemo,
      officeCount: region._count.offices,
      lguCount,
      documentCount,
      assistanceCount,
      approvedAssistanceCount
    };
  });

  return sendSuccess(
    res,
    {
      counts: {
        totalDocuments,
        totalLgus,
        aiProcessedDocuments,
        pendingReviews,
        reviewedDocuments,
        missingSubmissions,
        totalRegisteredUsers,
        activePersonnel,
        totalOffices,
        pendingAssistanceRequests,
        approvedRequests,
        completedTransactions
      },
      recentUploads,
      recentActivities,
      pendingApprovalList,
      latestAnnouncements,
      assistanceStatusDistribution,
      assistanceMonthlyTrends,
      regionalPerformance
    },
    "Dashboard summary retrieved"
  );
}

export async function getDocumentStatistics(req: Request, res: Response): Promise<Response> {
  const filters = dashboardFilterSchema.parse(req.query);
  const docWhere = buildDocumentWhere(filters);

  const [docsForMonthly, byCategoryRaw, processingRaw, categories] = await Promise.all([
    prisma.document.findMany({
      where: docWhere,
      select: { submittedAt: true, categoryId: true, processingStatus: true }
    }),
    prisma.document.groupBy({
      by: ["categoryId"],
      where: docWhere,
      _count: { _all: true }
    }),
    prisma.document.groupBy({
      by: ["processingStatus"],
      where: docWhere,
      _count: { _all: true }
    }),
    prisma.documentCategory.findMany({ select: { id: true, name: true } })
  ]);

  const categoryNameMap = new Map(categories.map((c) => [c.id, c.name]));
  const documentsByCategory = byCategoryRaw.map((row) => ({
    category: row.categoryId ? categoryNameMap.get(row.categoryId) ?? "Unknown" : "Uncategorized",
    count: row._count._all
  }));

  const monthCounts = new Map<string, number>();
  for (const doc of docsForMonthly) {
    const monthKey = doc.submittedAt.toISOString().slice(0, 7);
    monthCounts.set(monthKey, (monthCounts.get(monthKey) ?? 0) + 1);
  }
  const documentsByMonth = Array.from(monthCounts.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, count]) => ({ month, count }));

  const aiProcessingStats = processingRaw.map((row) => ({
    status: row.processingStatus,
    count: row._count._all
  }));

  return sendSuccess(
    res,
    {
      documentsByCategory,
      documentsByMonth,
      aiProcessingStats
    },
    "Document statistics retrieved"
  );
}

export async function getSubmissionStatistics(req: Request, res: Response): Promise<Response> {
  const filters = dashboardFilterSchema.parse(req.query);
  const lguReqWhere: Prisma.LguRequirementWhereInput = {
    ...(filters.lguId ? { lguId: filters.lguId } : {}),
    ...(filters.isDemo !== undefined ? { lgu: { isDemo: filters.isDemo === "true" } } : {})
  };

  const [byStatusRaw, lgus] = await Promise.all([
    prisma.lguRequirement.groupBy({
      by: ["currentStatus"],
      where: lguReqWhere,
      _count: { _all: true }
    }),
    prisma.lgu.findMany({
      where: {
        deletedAt: null,
        status: LguStatus.ACTIVE,
        ...(filters.lguId ? { id: filters.lguId } : {}),
        ...(filters.isDemo !== undefined ? { isDemo: filters.isDemo === "true" } : {})
      },
      select: {
        id: true,
        name: true,
        isDemo: true,
        lguRequirements: {
          select: { currentStatus: true }
        }
      },
      orderBy: { name: "asc" },
      take: 20
    })
  ]);

  const submissionStatusDistribution = byStatusRaw.map((row) => ({
    status: row.currentStatus,
    count: row._count._all
  }));

  const lguSubmissionStats = lgus.map((lgu) => {
    const totalAssigned = lgu.lguRequirements.length;
    const missing = lgu.lguRequirements.filter((r) => r.currentStatus === SubmissionStatus.NOT_SUBMITTED).length;
    const accepted = lgu.lguRequirements.filter((r) => r.currentStatus === SubmissionStatus.ACCEPTED).length;
    return {
      lguId: lgu.id,
      lguName: lgu.name,
      isDemo: lgu.isDemo,
      totalAssigned,
      submittedOrInProgress: totalAssigned - missing,
      accepted,
      missing
    };
  });

  return sendSuccess(
    res,
    {
      submissionStatusDistribution,
      lguSubmissionStats
    },
    "Submission statistics retrieved"
  );
}
