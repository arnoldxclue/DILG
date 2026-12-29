import path from "path";
import dotenv from "dotenv";
import argon2 from "argon2";
import { LguType, PrismaClient, RequirementFrequency, RoleName, SubmissionStatus } from "@prisma/client";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(process.cwd(), "../.env") });

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const demoPassword = process.env.DEMO_SEED_PASSWORD ?? "DemoPass@2026!";
  const passwordHash = await argon2.hash(demoPassword, { type: argon2.argon2id });

  // 1. Seed Roles
  const roleDefinitions = [
    {
      name: RoleName.ADMIN,
      displayName: "System Administrator",
      description: "Full administrative access: users, roles, LGUs, categories, requirements, audit logs, and reports.",
      permissions: {
        manageUsers: true,
        manageLgus: true,
        manageCategories: true,
        manageRequirements: true,
        uploadDocuments: true,
        downloadDocuments: true,
        reviewDocuments: true,
        viewAuditLogs: true,
        exportReports: true
      }
    },
    {
      name: RoleName.DILG_PERSONNEL,
      displayName: "DILG Personnel",
      description: "Upload documents, manage authorized office records, trigger AI analysis, and monitor submissions.",
      permissions: {
        manageUsers: false,
        manageLgus: false,
        manageCategories: false,
        manageRequirements: false,
        uploadDocuments: true,
        downloadDocuments: true,
        reviewDocuments: false,
        viewAuditLogs: false,
        exportReports: true
      }
    },
    {
      name: RoleName.REVIEWER,
      displayName: "Document Reviewer",
      description: "Review submitted documents, verify or correct AI outputs, add remarks, and update review/submission statuses.",
      permissions: {
        manageUsers: false,
        manageLgus: false,
        manageCategories: false,
        manageRequirements: false,
        uploadDocuments: false,
        downloadDocuments: true,
        reviewDocuments: true,
        viewAuditLogs: false,
        exportReports: true
      }
    },
    {
      name: RoleName.VIEWER,
      displayName: "Authorized Report Viewer",
      description: "View permitted metadata, dashboards, verified summaries, and export authorized reports.",
      permissions: {
        manageUsers: false,
        manageLgus: false,
        manageCategories: false,
        manageRequirements: false,
        uploadDocuments: false,
        downloadDocuments: false,
        reviewDocuments: false,
        viewAuditLogs: false,
        exportReports: true
      }
    }
  ];

  const roleMap = new Map<RoleName, string>();
  for (const roleDef of roleDefinitions) {
    const role = await prisma.role.upsert({
      where: { name: roleDef.name },
      update: {
        displayName: roleDef.displayName,
        description: roleDef.description,
        permissions: roleDef.permissions
      },
      create: roleDef
    });
    roleMap.set(role.name, role.id);
  }

  // 2. Seed Clearly Labeled Demo Users
  const demoUsers = [
    {
      email: "demo.admin@dilg-aid.local",
      username: "demo_admin",
      fullName: "[DEMO] Provincial System Admin",
      positionTitle: "Information Systems Officer (Demo)",
      roleName: RoleName.ADMIN
    },
    {
      email: "demo.personnel@dilg-aid.local",
      username: "demo_personnel",
      fullName: "[DEMO] LGOO Operations Staff",
      positionTitle: "Local Government Operations Officer (Demo)",
      roleName: RoleName.DILG_PERSONNEL
    },
    {
      email: "demo.reviewer@dilg-aid.local",
      username: "demo_reviewer",
      fullName: "[DEMO] Compliance Document Reviewer",
      positionTitle: "Program Evaluation Reviewer (Demo)",
      roleName: RoleName.REVIEWER
    },
    {
      email: "demo.viewer@dilg-aid.local",
      username: "demo_viewer",
      fullName: "[DEMO] Provincial Report Viewer",
      positionTitle: "Monitoring & Audit Observer (Demo)",
      roleName: RoleName.VIEWER
    }
  ];

  let demoAdminId = "";
  for (const u of demoUsers) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: {
        fullName: u.fullName,
        positionTitle: u.positionTitle,
        roleId: roleMap.get(u.roleName)!,
        isActive: true,
        isDemo: true
      },
      create: {
        email: u.email,
        username: u.username,
        fullName: u.fullName,
        positionTitle: u.positionTitle,
        passwordHash,
        roleId: roleMap.get(u.roleName)!,
        isActive: true,
        isDemo: true
      }
    });
    if (u.roleName === RoleName.ADMIN) {
      demoAdminId = user.id;
    }
  }

  // 3. Seed Configurable Document Categories
  const categories = [
    {
      code: "ACCOMPLISHMENT_REPORT",
      name: "Accomplishment Report",
      description: "Periodic narrative and quantitative reports on completed LGU activities and deliverables.",
      classificationKeywords: ["accomplishment", "activities conducted", "output", "milestone", "deliverables", "quarterly accomplishment"],
      sortOrder: 1
    },
    {
      code: "FINANCIAL_REPORT",
      name: "Financial Report",
      description: "Budget utilization, liquidation, disbursement, fund allocation, and financial statements.",
      classificationKeywords: ["budget", "expenditure", "utilization", "disbursement", "liquidation", "allotment", "php", "fund"],
      sortOrder: 2
    },
    {
      code: "RESOLUTION",
      name: "Resolution",
      description: "Sangguniang Bayan/Panlungsod/Panlalawigan formal resolutions and legislative enactments.",
      classificationKeywords: ["whereas", "resolved", "sanggunian", "resolution no", "unanimously", "session", "ordinance"],
      sortOrder: 3
    },
    {
      code: "MEMORANDUM",
      name: "Memorandum",
      description: "Official internal or inter-office directives, circulars, and advisories.",
      classificationKeywords: ["memorandum", "for:", "subject:", "directive", "advisory", "circular", "hereby directed"],
      sortOrder: 4
    },
    {
      code: "ANNUAL_REPORT",
      name: "Annual Report",
      description: "Comprehensive year-end LGU governance, operational, and performance summary reports.",
      classificationKeywords: ["annual report", "fiscal year", "year-end", "calendar year", "annual performance"],
      sortOrder: 5
    },
    {
      code: "COMPLIANCE_DOCUMENT",
      name: "Compliance Document",
      description: "Submissions demonstrating fulfillment of statutory or administrative requirements and checklists.",
      classificationKeywords: ["compliance", "seal of good", "full disclosure", "certification", "checklist", "adherence", "attestation"],
      sortOrder: 6
    },
    {
      code: "PROGRAM_REPORT",
      name: "Program Report",
      description: "Monitoring and implementation reports for specific national or local governance programs.",
      classificationKeywords: ["program", "project implementation", "beneficiaries", "subaybayan", "monitoring", "intervention"],
      sortOrder: 7
    },
    {
      code: "OTHER",
      name: "Other",
      description: "General administrative correspondence or documents not matching primary categories.",
      classificationKeywords: ["letter", "transmittal", "endorsement", "notice", "request"],
      sortOrder: 8
    }
  ];

  const categoryMap = new Map<string, string>();
  for (const cat of categories) {
    const record = await prisma.documentCategory.upsert({
      where: { code: cat.code },
      update: {
        name: cat.name,
        description: cat.description,
        classificationKeywords: cat.classificationKeywords,
        sortOrder: cat.sortOrder,
        isActive: true
      },
      create: cat
    });
    categoryMap.set(record.code, record.id);
  }

  // 4. Seed Fictional [DEMO] LGUs (clearly distinguished from official office records)
  const demoLgus = [
    {
      lguCode: "DEMO-LGU-001",
      name: "[DEMO] Municipality of San Isidro",
      lguType: LguType.MUNICIPALITY,
      municipality: "San Isidro (Demo)",
      province: "Iloilo (Demo Directory)",
      focalPerson: "[DEMO] Maria Clara Reyes",
      contactEmail: "demo.sanisidro@example.local",
      contactPhone: "+63-33-000-0101",
      isDemo: true
    },
    {
      lguCode: "DEMO-LGU-002",
      name: "[DEMO] Municipality of Santa Elena",
      lguType: LguType.MUNICIPALITY,
      municipality: "Santa Elena (Demo)",
      province: "Iloilo (Demo Directory)",
      focalPerson: "[DEMO] Jose Rizalino Santos",
      contactEmail: "demo.santaelena@example.local",
      contactPhone: "+63-33-000-0102",
      isDemo: true
    },
    {
      lguCode: "DEMO-LGU-003",
      name: "[DEMO] Municipality of Nueva Esperanza",
      lguType: LguType.MUNICIPALITY,
      municipality: "Nueva Esperanza (Demo)",
      province: "Iloilo (Demo Directory)",
      focalPerson: "[DEMO] Teresa Magbanua Demo",
      contactEmail: "demo.nuevaesperanza@example.local",
      contactPhone: "+63-33-000-0103",
      isDemo: true
    },
    {
      lguCode: "DEMO-LGU-004",
      name: "[DEMO] City of Villa Verde",
      lguType: LguType.COMPONENT_CITY,
      municipality: "Villa Verde City (Demo)",
      province: "Iloilo (Demo Directory)",
      focalPerson: "[DEMO] Ramon Magsaysay Demo",
      contactEmail: "demo.villaverde@example.local",
      contactPhone: "+63-33-000-0104",
      isDemo: true
    }
  ];

  const lguIds: string[] = [];
  for (const lguData of demoLgus) {
    const lgu = await prisma.lgu.upsert({
      where: { lguCode: lguData.lguCode },
      update: lguData,
      create: lguData
    });
    lguIds.push(lgu.id);
  }

  // 5. Seed Configurable [DEMO] Requirements & Initial LGU Assignments
  const demoRequirements = [
    {
      code: "DEMO-REQ-2026-Q4-AR",
      title: "[DEMO] Q4 2026 LGU Accomplishment Report",
      description: "Demonstration submission requirement for quarterly accomplishment reporting.",
      categoryCode: "ACCOMPLISHMENT_REPORT",
      frequency: RequirementFrequency.QUARTERLY,
      reportingPeriod: "Q4 2026",
      dueDate: new Date("2027-01-15T17:00:00.000Z")
    },
    {
      code: "DEMO-REQ-2026-Q4-FR",
      title: "[DEMO] Q4 2026 Fund Utilization & Financial Report",
      description: "Demonstration financial utilization checklist item for testing submission tracking.",
      categoryCode: "FINANCIAL_REPORT",
      frequency: RequirementFrequency.QUARTERLY,
      reportingPeriod: "Q4 2026",
      dueDate: new Date("2027-01-20T17:00:00.000Z")
    },
    {
      code: "DEMO-REQ-2026-COMP",
      title: "[DEMO] Annual Local Governance Compliance Attestation",
      description: "Configurable compliance document requirement template for demo verification.",
      categoryCode: "COMPLIANCE_DOCUMENT",
      frequency: RequirementFrequency.ANNUAL,
      reportingPeriod: "FY 2026",
      dueDate: new Date("2027-01-31T17:00:00.000Z")
    }
  ];

  for (const reqDef of demoRequirements) {
    const requirement = await prisma.requirement.upsert({
      where: { code: reqDef.code },
      update: {
        title: reqDef.title,
        description: reqDef.description,
        categoryId: categoryMap.get(reqDef.categoryCode),
        frequency: reqDef.frequency,
        reportingPeriod: reqDef.reportingPeriod,
        dueDate: reqDef.dueDate,
        isActive: true,
        isDemo: true
      },
      create: {
        code: reqDef.code,
        title: reqDef.title,
        description: reqDef.description,
        categoryId: categoryMap.get(reqDef.categoryCode),
        frequency: reqDef.frequency,
        reportingPeriod: reqDef.reportingPeriod,
        dueDate: reqDef.dueDate,
        isActive: true,
        isDemo: true,
        createdById: demoAdminId
      }
    });

    for (const lguId of lguIds) {
      await prisma.lguRequirement.upsert({
        where: {
          requirementId_lguId: {
            requirementId: requirement.id,
            lguId
          }
        },
        update: {},
        create: {
          requirementId: requirement.id,
          lguId,
          currentStatus: SubmissionStatus.NOT_SUBMITTED
        }
      });
    }
  }

  // 6. Seed Default System Settings
  const defaultSettings = [
    {
      key: "trackingPrefix",
      value: { prefix: "DILG-ILO" },
      description: "Configurable prefix used when generating document tracking numbers"
    },
    {
      key: "aiConfidenceThreshold",
      value: { threshold: 0.65 },
      description: "Minimum classification confidence before flagging prediction as low-confidence"
    },
    {
      key: "aiVerificationNotice",
      value: {
        message: "AI classifications, extracted metadata, and summaries are assistive suggestions only and require verification by authorized DILG personnel."
      },
      description: "Mandatory verification notice displayed on AI outputs and analytical reports"
    }
  ];

  for (const setting of defaultSettings) {
    await prisma.systemSetting.upsert({
      where: { key: setting.key },
      update: { description: setting.description },
      create: setting
    });
  }

  console.log("DILG-AID seed completed cleanly ([DEMO] roles, users, categories, LGUs, requirements, settings).");
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
