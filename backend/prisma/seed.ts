import argon2 from "argon2";
import {
  AnnouncementPriority,
  AssistancePriority,
  AssistanceStatus,
  LguType,
  OfficeLevel,
  PrismaClient,
  RequirementFrequency,
  RoleName,
  SubmissionStatus
} from "@prisma/client";

const prisma = new PrismaClient();

interface PermissionDef {
  code: string;
  module: string;
  name: string;
  description: string;
}

const PERMISSION_CATALOG: PermissionDef[] = [
  { code: "dashboard.view", module: "Dashboard", name: "View Dashboard", description: "Access analytics and executive summary dashboard." },
  { code: "users.view", module: "User Management", name: "View Users", description: "View user accounts and roles." },
  { code: "users.manage", module: "User Management", name: "Manage Users", description: "Create, edit, and activate/deactivate users." },
  { code: "users.reset_password", module: "User Management", name: "Reset User Passwords", description: "Reset user credentials and unlock accounts." },
  { code: "roles.view", module: "System Administration", name: "View Roles & Permissions", description: "Inspect RBAC role definitions and permission matrix." },
  { code: "roles.manage", module: "System Administration", name: "Manage Roles & Permissions", description: "Configure role-permission assignments." },
  { code: "offices.view", module: "Office Management", name: "View DILG Offices", description: "View regional, provincial, and field offices." },
  { code: "offices.manage", module: "Office Management", name: "Manage DILG Offices", description: "Create and update institutional office directory records." },
  { code: "geography.view", module: "LGU Management", name: "View Geographic Hierarchy", description: "View regions, provinces, cities/municipalities, and barangays." },
  { code: "geography.manage", module: "System Administration", name: "Manage Geographic Hierarchy", description: "Create and update geographic hierarchy entities." },
  { code: "lgus.view", module: "LGU Management", name: "View LGUs", description: "View LGU directory and status." },
  { code: "lgus.view_contacts", module: "LGU Management", name: "View LGU Contacts", description: "View LGU focal persons and contact details." },
  { code: "lgus.manage", module: "LGU Management", name: "Manage LGUs", description: "Register, edit, and archive LGU profiles." },
  { code: "assistance.view", module: "Assistance Requests", name: "View Assistance Requests", description: "View LGU assistance requests and timelines." },
  { code: "assistance.create", module: "Assistance Requests", name: "Create Assistance Requests", description: "Encode, submit, and attach documents to assistance requests." },
  { code: "assistance.assign", module: "Assistance Requests", name: "Assign Assistance Requests", description: "Assign requests to DILG personnel for processing." },
  { code: "assistance.review", module: "Assistance Requests", name: "Review Assistance Requests", description: "Evaluate requests and mark for compliance or review." },
  { code: "assistance.approve", module: "Assistance Requests", name: "Approve/Reject Assistance Requests", description: "Grant final approval, rejection, or completion status." },
  { code: "documents.view", module: "Document Management", name: "View Documents", description: "Browse authorized document records and metadata." },
  { code: "documents.upload", module: "Document Management", name: "Upload Documents", description: "Upload digital documents and new document versions." },
  { code: "documents.download", module: "Document Management", name: "Download Documents", description: "Preview and download stored document binaries." },
  { code: "documents.manage", module: "Document Management", name: "Edit Document Metadata", description: "Update document metadata and category assignments." },
  { code: "documents.delete", module: "Document Management", name: "Archive/Delete Documents", description: "Archive or soft-delete authorized document records." },
  { code: "ai.view", module: "AI Document Intelligence", name: "View AI Analyses", description: "View OCR extracted text, classifications, and summaries." },
  { code: "ai.process", module: "AI Document Intelligence", name: "Run AI/OCR Processing", description: "Trigger or retry OCR extraction and AI classification jobs." },
  { code: "ai.verify", module: "AI Document Intelligence", name: "Verify AI Outputs", description: "Validate or override AI-generated classification and metadata." },
  { code: "compliance.view", module: "Compliance Monitoring", name: "View Compliance Monitoring", description: "View submission checklists and LGU tracking matrices." },
  { code: "compliance.manage", module: "Compliance Monitoring", name: "Manage Requirements & Submissions", description: "Configure requirements, deadlines, and submission records." },
  { code: "reviews.perform", module: "Document Review", name: "Perform Document Reviews", description: "Submit formal reviewer remarks and status decisions." },
  { code: "communications.view", module: "Communications", name: "View Announcements", description: "Read institutional advisories and announcements." },
  { code: "communications.manage", module: "Communications", name: "Manage Announcements", description: "Publish, pin, and manage advisories and communications." },
  { code: "reports.view", module: "Reports and Analytics", name: "View Reports", description: "Access institutional summary tables and charts." },
  { code: "reports.export", module: "Reports and Analytics", name: "Export Reports", description: "Download PDF and Excel institutional reports." },
  { code: "audit.view", module: "Audit Trail", name: "View Audit Trail", description: "Inspect system audit logs and login history." },
  { code: "system.manage", module: "System Administration", name: "Manage System Settings", description: "Configure institutional settings, thresholds, and administration." }
];

const ALL_CODES = PERMISSION_CATALOG.map((p) => p.code);

const ROLE_DEFINITIONS: Array<{
  name: RoleName;
  displayName: string;
  description: string;
  permissions: string[];
}> = [
  {
    name: RoleName.SUPER_ADMINISTRATOR,
    displayName: "Super Administrator",
    description: "Highest institutional oversight with unrestricted system configuration and RBAC governance.",
    permissions: ALL_CODES
  },
  {
    name: RoleName.DILG_ADMINISTRATOR,
    displayName: "DILG Administrator",
    description: "Department-level system administrator managing operations, offices, users, and workflows.",
    permissions: ALL_CODES
  },
  {
    name: RoleName.ADMIN,
    displayName: "Administrator",
    description: "Legacy system administrator role preserving full administrative compatibility.",
    permissions: ALL_CODES
  },
  {
    name: RoleName.REGIONAL_ADMINISTRATOR,
    displayName: "Regional Administrator",
    description: "Regional office administrator overseeing provinces, LGUs, requests, and reporting.",
    permissions: ALL_CODES.filter((c) => c !== "roles.manage" && c !== "system.manage")
  },
  {
    name: RoleName.PROVINCIAL_ADMINISTRATOR,
    displayName: "Provincial Administrator",
    description: "Provincial office administrator managing LGUs, staff workflows, documents, and compliance.",
    permissions: ALL_CODES.filter((c) => !["roles.manage", "system.manage", "geography.manage"].includes(c))
  },
  {
    name: RoleName.CITY_MUNICIPAL_ADMINISTRATOR,
    displayName: "City/Municipal Administrator",
    description: "Field operations administrator coordinating municipal LGUs, encoding, and assistance requests.",
    permissions: [
      "dashboard.view",
      "offices.view",
      "geography.view",
      "lgus.view",
      "lgus.view_contacts",
      "lgus.manage",
      "assistance.view",
      "assistance.create",
      "assistance.assign",
      "assistance.review",
      "documents.view",
      "documents.upload",
      "documents.download",
      "documents.manage",
      "ai.view",
      "ai.process",
      "compliance.view",
      "compliance.manage",
      "communications.view",
      "reports.view",
      "reports.export"
    ]
  },
  {
    name: RoleName.DILG_PERSONNEL,
    displayName: "DILG Personnel",
    description: "Authorized office personnel handling documents, AI processing, LGU updates, and assistance requests.",
    permissions: [
      "dashboard.view",
      "offices.view",
      "geography.view",
      "lgus.view",
      "lgus.view_contacts",
      "lgus.manage",
      "assistance.view",
      "assistance.create",
      "assistance.assign",
      "documents.view",
      "documents.upload",
      "documents.download",
      "documents.manage",
      "ai.view",
      "ai.process",
      "compliance.view",
      "compliance.manage",
      "communications.view",
      "reports.view",
      "reports.export"
    ]
  },
  {
    name: RoleName.ENCODER,
    displayName: "Encoder",
    description: "Frontline data and document encoder submitting assistance requests and digital records.",
    permissions: [
      "dashboard.view",
      "offices.view",
      "geography.view",
      "lgus.view",
      "lgus.view_contacts",
      "assistance.view",
      "assistance.create",
      "documents.view",
      "documents.upload",
      "documents.download",
      "ai.view",
      "ai.process",
      "compliance.view",
      "communications.view",
      "reports.view"
    ]
  },
  {
    name: RoleName.REVIEWER,
    displayName: "Reviewer",
    description: "Technical evaluator verifying OCR/AI outputs, reviewing documents, and evaluating requests.",
    permissions: [
      "dashboard.view",
      "offices.view",
      "geography.view",
      "lgus.view",
      "lgus.view_contacts",
      "assistance.view",
      "assistance.review",
      "documents.view",
      "documents.download",
      "ai.view",
      "ai.verify",
      "compliance.view",
      "reviews.perform",
      "communications.view",
      "reports.view",
      "reports.export"
    ]
  },
  {
    name: RoleName.APPROVING_OFFICER,
    displayName: "Approving Officer",
    description: "Senior signatory approving/rejecting assistance requests and confirming compliance reviews.",
    permissions: [
      "dashboard.view",
      "offices.view",
      "geography.view",
      "lgus.view",
      "lgus.view_contacts",
      "assistance.view",
      "assistance.assign",
      "assistance.review",
      "assistance.approve",
      "documents.view",
      "documents.download",
      "ai.view",
      "ai.verify",
      "compliance.view",
      "reviews.perform",
      "communications.view",
      "communications.manage",
      "reports.view",
      "reports.export",
      "audit.view"
    ]
  },
  {
    name: RoleName.READ_ONLY_USER,
    displayName: "Read-Only User",
    description: "Restricted observer with read-only access to dashboards, anonymized summaries, and reports.",
    permissions: [
      "dashboard.view",
      "offices.view",
      "geography.view",
      "lgus.view",
      "assistance.view",
      "documents.view",
      "ai.view",
      "compliance.view",
      "communications.view",
      "reports.view",
      "reports.export"
    ]
  },
  {
    name: RoleName.VIEWER,
    displayName: "Authorized Viewer",
    description: "Legacy read-only observer role for permitted dashboards and reports.",
    permissions: [
      "dashboard.view",
      "offices.view",
      "geography.view",
      "lgus.view",
      "assistance.view",
      "documents.view",
      "ai.view",
      "compliance.view",
      "communications.view",
      "reports.view",
      "reports.export"
    ]
  }
];

async function main() {
  // 1. Seed Granular Permissions Catalog
  const permissionMap = new Map<string, string>();
  for (const p of PERMISSION_CATALOG) {
    const rec = await prisma.permission.upsert({
      where: { code: p.code },
      update: { module: p.module, name: p.name, description: p.description },
      create: p
    });
    permissionMap.set(p.code, rec.id);
  }

  // 2. Seed Roles and Role-Permission Matrix
  const roleMap = new Map<RoleName, string>();
  for (const r of ROLE_DEFINITIONS) {
    const roleRecord = await prisma.role.upsert({
      where: { name: r.name },
      update: {
        displayName: r.displayName,
        description: r.description,
        permissions: Object.fromEntries(r.permissions.map((code) => [code, true]))
      },
      create: {
        name: r.name,
        displayName: r.displayName,
        description: r.description,
        permissions: Object.fromEntries(r.permissions.map((code) => [code, true]))
      }
    });
    roleMap.set(r.name, roleRecord.id);

    for (const permCode of r.permissions) {
      const permId = permissionMap.get(permCode);
      if (!permId) continue;
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: roleRecord.id,
            permissionId: permId
          }
        },
        update: {},
        create: {
          roleId: roleRecord.id,
          permissionId: permId
        }
      });
    }
  }

  // 3. Seed [DEMO] Geographic Hierarchy & Institutional Offices
  const regionVI = await prisma.region.upsert({
    where: { code: "DEMO-REG-VI" },
    update: {
      name: "[DEMO] Region VI - Western Visayas",
      description: "Demonstration geographic region covering Iloilo & Western Visayas sample directory.",
      isDemo: true
    },
    create: {
      code: "DEMO-REG-VI",
      name: "[DEMO] Region VI - Western Visayas",
      description: "Demonstration geographic region covering Iloilo & Western Visayas sample directory.",
      isDemo: true
    }
  });

  const regionVII = await prisma.region.upsert({
    where: { code: "DEMO-REG-VII" },
    update: {
      name: "[DEMO] Region VII - Central Visayas",
      description: "Demonstration secondary region for regional performance comparison charts.",
      isDemo: true
    },
    create: {
      code: "DEMO-REG-VII",
      name: "[DEMO] Region VII - Central Visayas",
      description: "Demonstration secondary region for regional performance comparison charts.",
      isDemo: true
    }
  });

  const provinceIloilo = await prisma.province.upsert({
    where: { code: "DEMO-PROV-ILO" },
    update: {
      regionId: regionVI.id,
      name: "Iloilo (Demo Directory)",
      isDemo: true
    },
    create: {
      regionId: regionVI.id,
      code: "DEMO-PROV-ILO",
      name: "Iloilo (Demo Directory)",
      isDemo: true
    }
  });

  const provinceCapiz = await prisma.province.upsert({
    where: { code: "DEMO-PROV-CAP" },
    update: {
      regionId: regionVI.id,
      name: "Capiz (Demo Directory)",
      isDemo: true
    },
    create: {
      regionId: regionVI.id,
      code: "DEMO-PROV-CAP",
      name: "Capiz (Demo Directory)",
      isDemo: true
    }
  });

  await prisma.province.upsert({
    where: { code: "DEMO-PROV-CEB" },
    update: {
      regionId: regionVII.id,
      name: "Cebu (Demo Directory)",
      isDemo: true
    },
    create: {
      regionId: regionVII.id,
      code: "DEMO-PROV-CEB",
      name: "Cebu (Demo Directory)",
      isDemo: true
    }
  });

  const cmSanIsidro = await prisma.cityMunicipality.upsert({
    where: { code: "DEMO-CM-SANISIDRO" },
    update: {
      provinceId: provinceIloilo.id,
      name: "San Isidro (Demo)",
      classification: "1st Class Municipality",
      isDemo: true
    },
    create: {
      provinceId: provinceIloilo.id,
      code: "DEMO-CM-SANISIDRO",
      name: "San Isidro (Demo)",
      classification: "1st Class Municipality",
      isDemo: true
    }
  });

  const cmSantaElena = await prisma.cityMunicipality.upsert({
    where: { code: "DEMO-CM-SANTAELENA" },
    update: {
      provinceId: provinceIloilo.id,
      name: "Santa Elena (Demo)",
      classification: "2nd Class Municipality",
      isDemo: true
    },
    create: {
      provinceId: provinceIloilo.id,
      code: "DEMO-CM-SANTAELENA",
      name: "Santa Elena (Demo)",
      classification: "2nd Class Municipality",
      isDemo: true
    }
  });

  const cmNuevaEsp = await prisma.cityMunicipality.upsert({
    where: { code: "DEMO-CM-NUEVAESP" },
    update: {
      provinceId: provinceIloilo.id,
      name: "Nueva Esperanza (Demo)",
      classification: "3rd Class Municipality",
      isDemo: true
    },
    create: {
      provinceId: provinceIloilo.id,
      code: "DEMO-CM-NUEVAESP",
      name: "Nueva Esperanza (Demo)",
      classification: "3rd Class Municipality",
      isDemo: true
    }
  });

  const cmVillaVerde = await prisma.cityMunicipality.upsert({
    where: { code: "DEMO-CM-VILLAVERDE" },
    update: {
      provinceId: provinceIloilo.id,
      name: "Villa Verde City (Demo)",
      classification: "Component City",
      isDemo: true
    },
    create: {
      provinceId: provinceIloilo.id,
      code: "DEMO-CM-VILLAVERDE",
      name: "Villa Verde City (Demo)",
      classification: "Component City",
      isDemo: true
    }
  });

  await prisma.cityMunicipality.upsert({
    where: { code: "DEMO-CM-ROXASDEMO" },
    update: {
      provinceId: provinceCapiz.id,
      name: "Pontevedra Demo (Capiz)",
      classification: "3rd Class Municipality",
      isDemo: true
    },
    create: {
      provinceId: provinceCapiz.id,
      code: "DEMO-CM-ROXASDEMO",
      name: "Pontevedra Demo (Capiz)",
      classification: "3rd Class Municipality",
      isDemo: true
    }
  });

  const brgySanIsidroPob = await prisma.barangay.upsert({
    where: { code: "DEMO-BRGY-SI-01" },
    update: { cityMunicipalityId: cmSanIsidro.id, name: "Poblacion Norte (Demo)", isDemo: true },
    create: { cityMunicipalityId: cmSanIsidro.id, code: "DEMO-BRGY-SI-01", name: "Poblacion Norte (Demo)", isDemo: true }
  });

  const brgySantaElenaPob = await prisma.barangay.upsert({
    where: { code: "DEMO-BRGY-SE-01" },
    update: { cityMunicipalityId: cmSantaElena.id, name: "Poblacion Ilawod (Demo)", isDemo: true },
    create: { cityMunicipalityId: cmSantaElena.id, code: "DEMO-BRGY-SE-01", name: "Poblacion Ilawod (Demo)", isDemo: true }
  });

  const officeReg6 = await prisma.office.upsert({
    where: { officeCode: "DEMO-OFF-REG6" },
    update: {
      name: "[DEMO] DILG Regional Office VI",
      officeLevel: OfficeLevel.REGIONAL,
      regionId: regionVI.id,
      address: "Demo Institutional Complex, Region VI",
      contactEmail: "demo.reg6@dilg-aid.local",
      contactPhone: "+63-33-000-1000",
      headOfficer: "[DEMO] Regional Director Office",
      isActive: true,
      isDemo: true
    },
    create: {
      officeCode: "DEMO-OFF-REG6",
      name: "[DEMO] DILG Regional Office VI",
      officeLevel: OfficeLevel.REGIONAL,
      regionId: regionVI.id,
      address: "Demo Institutional Complex, Region VI",
      contactEmail: "demo.reg6@dilg-aid.local",
      contactPhone: "+63-33-000-1000",
      headOfficer: "[DEMO] Regional Director Office",
      isActive: true,
      isDemo: true
    }
  });

  const officeIloilo = await prisma.office.upsert({
    where: { officeCode: "DEMO-OFF-ILO" },
    update: {
      name: "[DEMO] DILG Iloilo Provincial Office",
      officeLevel: OfficeLevel.PROVINCIAL,
      regionId: regionVI.id,
      provinceId: provinceIloilo.id,
      address: "Demo Provincial Operations Center, Iloilo",
      contactEmail: "demo.iloilo@dilg-aid.local",
      contactPhone: "+63-33-000-2000",
      headOfficer: "[DEMO] Provincial Director Office",
      isActive: true,
      isDemo: true
    },
    create: {
      officeCode: "DEMO-OFF-ILO",
      name: "[DEMO] DILG Iloilo Provincial Office",
      officeLevel: OfficeLevel.PROVINCIAL,
      regionId: regionVI.id,
      provinceId: provinceIloilo.id,
      address: "Demo Provincial Operations Center, Iloilo",
      contactEmail: "demo.iloilo@dilg-aid.local",
      contactPhone: "+63-33-000-2000",
      headOfficer: "[DEMO] Provincial Director Office",
      isActive: true,
      isDemo: true
    }
  });

  const officeVillaVerde = await prisma.office.upsert({
    where: { officeCode: "DEMO-OFF-VV" },
    update: {
      name: "[DEMO] DILG Villa Verde City Operations Office",
      officeLevel: OfficeLevel.CITY_MUNICIPAL,
      regionId: regionVI.id,
      provinceId: provinceIloilo.id,
      cityMunicipalityId: cmVillaVerde.id,
      address: "Demo City Operations Desk, Villa Verde City",
      contactEmail: "demo.villaverde-office@dilg-aid.local",
      contactPhone: "+63-33-000-3000",
      headOfficer: "[DEMO] CLGOO Field Office",
      isActive: true,
      isDemo: true
    },
    create: {
      officeCode: "DEMO-OFF-VV",
      name: "[DEMO] DILG Villa Verde City Operations Office",
      officeLevel: OfficeLevel.CITY_MUNICIPAL,
      regionId: regionVI.id,
      provinceId: provinceIloilo.id,
      cityMunicipalityId: cmVillaVerde.id,
      address: "Demo City Operations Desk, Villa Verde City",
      contactEmail: "demo.villaverde-office@dilg-aid.local",
      contactPhone: "+63-33-000-3000",
      headOfficer: "[DEMO] CLGOO Field Office",
      isActive: true,
      isDemo: true
    }
  });

  // 4. Seed Demo Users (all use DemoPass@2026! and clearly carry isDemo: true)
  const passwordHash = await argon2.hash("DemoPass@2026!", { type: argon2.argon2id });

  const demoUsers = [
    {
      email: "demo.admin@dilg-aid.local",
      username: "demo_admin",
      fullName: "[DEMO] Provincial System Administrator",
      positionTitle: "Provincial Information Systems Admin (Demo)",
      roleName: RoleName.ADMIN,
      officeId: officeIloilo.id
    },
    {
      email: "demo.superadmin@dilg-aid.local",
      username: "demo_super_admin",
      fullName: "[DEMO] Regional Super Administrator",
      positionTitle: "Super Administrator (Demo)",
      roleName: RoleName.SUPER_ADMINISTRATOR,
      officeId: officeReg6.id
    },
    {
      email: "demo.personnel@dilg-aid.local",
      username: "demo_personnel",
      fullName: "[DEMO] LGOO Operations Staff",
      positionTitle: "Local Government Operations Officer (Demo)",
      roleName: RoleName.DILG_PERSONNEL,
      officeId: officeIloilo.id
    },
    {
      email: "demo.encoder@dilg-aid.local",
      username: "demo_encoder",
      fullName: "[DEMO] Provincial Records Encoder",
      positionTitle: "Records & Assistance Encoder (Demo)",
      roleName: RoleName.ENCODER,
      officeId: officeIloilo.id
    },
    {
      email: "demo.reviewer@dilg-aid.local",
      username: "demo_reviewer",
      fullName: "[DEMO] Compliance Document Reviewer",
      positionTitle: "Program Evaluation Reviewer (Demo)",
      roleName: RoleName.REVIEWER,
      officeId: officeIloilo.id
    },
    {
      email: "demo.approver@dilg-aid.local",
      username: "demo_approver",
      fullName: "[DEMO] Provincial Approving Officer",
      positionTitle: "Approving Signatory Officer (Demo)",
      roleName: RoleName.APPROVING_OFFICER,
      officeId: officeIloilo.id
    },
    {
      email: "demo.viewer@dilg-aid.local",
      username: "demo_viewer",
      fullName: "[DEMO] Provincial Report Viewer",
      positionTitle: "Monitoring & Audit Observer (Demo)",
      roleName: RoleName.VIEWER,
      officeId: officeIloilo.id
    }
  ];

  const userMap = new Map<string, string>();
  for (const u of demoUsers) {
    const roleId = roleMap.get(u.roleName)!;
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: {
        fullName: u.fullName,
        positionTitle: u.positionTitle,
        roleId,
        assignedOfficeId: u.officeId,
        isActive: true,
        isDemo: true
      },
      create: {
        email: u.email,
        username: u.username,
        fullName: u.fullName,
        positionTitle: u.positionTitle,
        passwordHash,
        roleId,
        assignedOfficeId: u.officeId,
        isActive: true,
        isDemo: true
      }
    });
    userMap.set(u.username, user.id);

    await prisma.userRole.upsert({
      where: {
        userId_roleId: {
          userId: user.id,
          roleId
        }
      },
      update: {},
      create: {
        userId: user.id,
        roleId
      }
    });
  }

  const demoAdminId = userMap.get("demo_admin")!;
  const demoPersonnelId = userMap.get("demo_personnel")!;
  const demoReviewerId = userMap.get("demo_reviewer")!;
  const demoApproverId = userMap.get("demo_approver")!;

  // 5. Seed Configurable Document Categories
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

  // 6. Seed Fictional [DEMO] LGUs Linked to Geographic Hierarchy & Offices
  const demoLgus = [
    {
      lguCode: "DEMO-LGU-001",
      name: "[DEMO] Municipality of San Isidro",
      lguType: LguType.MUNICIPALITY,
      lguClassification: "1st Class Municipality (Demo)",
      municipality: "San Isidro (Demo)",
      province: "Iloilo (Demo Directory)",
      regionId: regionVI.id,
      provinceId: provinceIloilo.id,
      cityMunicipalityId: cmSanIsidro.id,
      barangayId: brgySanIsidroPob.id,
      assignedOfficeId: officeIloilo.id,
      focalPerson: "[DEMO] Maria Clara Reyes",
      contactEmail: "demo.sanisidro@example.local",
      contactPhone: "+63-33-000-0101",
      isDemo: true
    },
    {
      lguCode: "DEMO-LGU-002",
      name: "[DEMO] Municipality of Santa Elena",
      lguType: LguType.MUNICIPALITY,
      lguClassification: "2nd Class Municipality (Demo)",
      municipality: "Santa Elena (Demo)",
      province: "Iloilo (Demo Directory)",
      regionId: regionVI.id,
      provinceId: provinceIloilo.id,
      cityMunicipalityId: cmSantaElena.id,
      barangayId: brgySantaElenaPob.id,
      assignedOfficeId: officeIloilo.id,
      focalPerson: "[DEMO] Jose Rizalino Santos",
      contactEmail: "demo.santaelena@example.local",
      contactPhone: "+63-33-000-0102",
      isDemo: true
    },
    {
      lguCode: "DEMO-LGU-003",
      name: "[DEMO] Municipality of Nueva Esperanza",
      lguType: LguType.MUNICIPALITY,
      lguClassification: "3rd Class Municipality (Demo)",
      municipality: "Nueva Esperanza (Demo)",
      province: "Iloilo (Demo Directory)",
      regionId: regionVI.id,
      provinceId: provinceIloilo.id,
      cityMunicipalityId: cmNuevaEsp.id,
      barangayId: null,
      assignedOfficeId: officeIloilo.id,
      focalPerson: "[DEMO] Teresa Magbanua Demo",
      contactEmail: "demo.nuevaesperanza@example.local",
      contactPhone: "+63-33-000-0103",
      isDemo: true
    },
    {
      lguCode: "DEMO-LGU-004",
      name: "[DEMO] City of Villa Verde",
      lguType: LguType.COMPONENT_CITY,
      lguClassification: "Component City (Demo)",
      municipality: "Villa Verde City (Demo)",
      province: "Iloilo (Demo Directory)",
      regionId: regionVI.id,
      provinceId: provinceIloilo.id,
      cityMunicipalityId: cmVillaVerde.id,
      barangayId: null,
      assignedOfficeId: officeVillaVerde.id,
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

  // 7. Seed Configurable [DEMO] Requirements & Initial LGU Assignments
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

  // 8. Seed Sample [DEMO] Assistance Requests & Timelines
  const now = new Date();
  const demoRequests = [
    {
      referenceNumber: "DEMO-AR-2026-0001",
      title: "[DEMO] Technical Assistance on Local DRRM Plan Updating",
      requestType: "Technical Advisory",
      description: "Demonstration request for capacity-building facilitation and DRRM plan template alignment.",
      lguId: lguIds[0],
      officeId: officeIloilo.id,
      submittedById: demoPersonnelId,
      assignedToId: demoPersonnelId,
      reviewedById: demoReviewerId,
      approvedById: null,
      status: AssistanceStatus.UNDER_REVIEW,
      priority: AssistancePriority.HIGH,
      requestedAmount: null,
      remarks: "[DEMO] Initial completeness check verified; routed to technical evaluator.",
      recommendations: "Schedule joint provincial coaching workshop.",
      submittedAt: new Date(now.getTime() - 4 * 86400_000),
      reviewedAt: new Date(now.getTime() - 2 * 86400_000),
      approvedAt: null,
      completedAt: null
    },
    {
      referenceNumber: "DEMO-AR-2026-0002",
      title: "[DEMO] Seal of Good Local Governance Readiness Assessment",
      requestType: "Governance Coaching",
      description: "Demonstration request for pre-assessment walkthrough across financial and social protection indicators.",
      lguId: lguIds[1],
      officeId: officeIloilo.id,
      submittedById: demoPersonnelId,
      assignedToId: demoPersonnelId,
      reviewedById: demoReviewerId,
      approvedById: demoApproverId,
      status: AssistanceStatus.APPROVED,
      priority: AssistancePriority.NORMAL,
      requestedAmount: null,
      remarks: "[DEMO] Approved for on-site mock validation.",
      recommendations: "Assign LGOO validation pair for Q1 briefing.",
      submittedAt: new Date(now.getTime() - 8 * 86400_000),
      reviewedAt: new Date(now.getTime() - 6 * 86400_000),
      approvedAt: new Date(now.getTime() - 3 * 86400_000),
      completedAt: null
    },
    {
      referenceNumber: "DEMO-AR-2026-0003",
      title: "[DEMO] Barangay Tanod & Lupon Tagapamayapa Capability Refresher",
      requestType: "Capability Building",
      description: "Demonstration request for Katarungang Pambarangay orientation materials and resource speaker coordination.",
      lguId: lguIds[2],
      officeId: officeIloilo.id,
      submittedById: demoPersonnelId,
      assignedToId: null,
      reviewedById: null,
      approvedById: null,
      status: AssistanceStatus.SUBMITTED,
      priority: AssistancePriority.NORMAL,
      requestedAmount: null,
      remarks: "[DEMO] Submitted by municipal focal person for assignment.",
      recommendations: null,
      submittedAt: new Date(now.getTime() - 1 * 86400_000),
      reviewedAt: null,
      approvedAt: null,
      completedAt: null
    },
    {
      referenceNumber: "DEMO-AR-2026-0004",
      title: "[DEMO] Full Disclosure Policy Portal Onboarding Support",
      requestType: "Systems & Transparency Support",
      description: "Demonstration request completed cleanly with training walkthrough and verification checklist.",
      lguId: lguIds[3],
      officeId: officeVillaVerde.id,
      submittedById: demoPersonnelId,
      assignedToId: demoPersonnelId,
      reviewedById: demoReviewerId,
      approvedById: demoApproverId,
      status: AssistanceStatus.COMPLETED,
      priority: AssistancePriority.LOW,
      requestedAmount: null,
      remarks: "[DEMO] Onboarding session completed and acknowledged.",
      recommendations: "Maintain quarterly posting monitoring.",
      submittedAt: new Date(now.getTime() - 14 * 86400_000),
      reviewedAt: new Date(now.getTime() - 12 * 86400_000),
      approvedAt: new Date(now.getTime() - 10 * 86400_000),
      completedAt: new Date(now.getTime() - 7 * 86400_000)
    }
  ];

  for (const ar of demoRequests) {
    const saved = await prisma.assistanceRequest.upsert({
      where: { referenceNumber: ar.referenceNumber },
      update: { ...ar, isDemo: true },
      create: { ...ar, isDemo: true }
    });

    const historyCount = await prisma.assistanceRequestHistory.count({
      where: { requestId: saved.id }
    });
    if (historyCount === 0) {
      await prisma.assistanceRequestHistory.create({
        data: {
          requestId: saved.id,
          actorId: ar.submittedById,
          fromStatus: null,
          toStatus: ar.status,
          action: "DEMO_SEED_INITIALIZED",
          notes: `[DEMO] Demonstration assistance request initialized in status ${ar.status}.`
        }
      });
    }
  }

  // 9. Seed Sample [DEMO] Institutional Announcements
  const demoAnnouncements = [
    {
      title: "[DEMO] OJT System Notice: Demonstration Data Separation Policy",
      content:
        "All LGUs, regional directories, assistance requests, and compliance records prefixed with [DEMO] are demonstration data for evaluation and OJT testing. Do not mistake demo records for official DILG issuances.",
      category: "System Notice",
      priority: AnnouncementPriority.IMPORTANT,
      targetRegionId: regionVI.id,
      publishedById: demoAdminId,
      isPinned: true,
      isActive: true,
      isDemo: true
    },
    {
      title: "[DEMO] Q4 Reporting Window Checklist Reminder",
      content:
        "[DEMO] Authorized LGU focal teams may submit Q4 Accomplishment and Fund Utilization documents via Document Management for OCR indexing and human verification.",
      category: "Compliance Advisory",
      priority: AnnouncementPriority.NORMAL,
      targetRegionId: regionVI.id,
      publishedById: demoApproverId,
      isPinned: false,
      isActive: true,
      isDemo: true
    }
  ];

  for (const ann of demoAnnouncements) {
    const existing = await prisma.announcement.findFirst({
      where: { title: ann.title, isDemo: true }
    });
    if (!existing) {
      await prisma.announcement.create({ data: ann });
    }
  }

  // 10. Seed Default System Settings
  const defaultSettings = [
    {
      key: "trackingPrefix",
      value: { prefix: "DILG-ILO" },
      description: "Configurable prefix used when generating document tracking numbers"
    },
    {
      key: "assistancePrefix",
      value: { prefix: "DILG-AR" },
      description: "Configurable prefix used when generating assistance request reference numbers"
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

  console.log("DILG-AID institutional seed completed cleanly ([DEMO] roles, permissions, regions, offices, users, categories, LGUs, requirements, assistance requests, announcements, settings).");
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
