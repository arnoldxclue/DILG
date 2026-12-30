-- CreateEnum
CREATE TYPE "OfficeLevel" AS ENUM ('CENTRAL', 'REGIONAL', 'PROVINCIAL', 'CITY_MUNICIPAL');

-- CreateEnum
CREATE TYPE "AssistanceStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'FOR_COMPLIANCE', 'APPROVED', 'REJECTED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "AssistancePriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "AnnouncementPriority" AS ENUM ('NORMAL', 'IMPORTANT', 'URGENT');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'ASSISTANCE_SUBMITTED';
ALTER TYPE "NotificationType" ADD VALUE 'ASSISTANCE_STATUS_CHANGED';
ALTER TYPE "NotificationType" ADD VALUE 'ANNOUNCEMENT_PUBLISHED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "RoleName" ADD VALUE 'SUPER_ADMINISTRATOR';
ALTER TYPE "RoleName" ADD VALUE 'DILG_ADMINISTRATOR';
ALTER TYPE "RoleName" ADD VALUE 'REGIONAL_ADMINISTRATOR';
ALTER TYPE "RoleName" ADD VALUE 'PROVINCIAL_ADMINISTRATOR';
ALTER TYPE "RoleName" ADD VALUE 'CITY_MUNICIPAL_ADMINISTRATOR';
ALTER TYPE "RoleName" ADD VALUE 'ENCODER';
ALTER TYPE "RoleName" ADD VALUE 'APPROVING_OFFICER';
ALTER TYPE "RoleName" ADD VALUE 'READ_ONLY_USER';

-- AlterTable
ALTER TABLE "lgus" ADD COLUMN     "assigned_office_id" UUID,
ADD COLUMN     "barangay_id" UUID,
ADD COLUMN     "city_municipality_id" UUID,
ADD COLUMN     "lgu_classification" TEXT,
ADD COLUMN     "province_id" UUID,
ADD COLUMN     "region_id" UUID;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "assigned_office_id" UUID,
ADD COLUMN     "mfa_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "mfa_secret" TEXT;

-- CreateTable
CREATE TABLE "permissions" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "regions" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "regions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provinces" (
    "id" UUID NOT NULL,
    "region_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "provinces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cities_municipalities" (
    "id" UUID NOT NULL,
    "province_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "classification" TEXT NOT NULL DEFAULT 'Municipality',
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cities_municipalities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "barangays" (
    "id" UUID NOT NULL,
    "city_municipality_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "barangays_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offices" (
    "id" UUID NOT NULL,
    "office_code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "office_level" "OfficeLevel" NOT NULL DEFAULT 'PROVINCIAL',
    "region_id" UUID,
    "province_id" UUID,
    "city_municipality_id" UUID,
    "address" TEXT,
    "contact_email" TEXT,
    "contact_phone" TEXT,
    "head_officer" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "offices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assistance_requests" (
    "id" UUID NOT NULL,
    "reference_number" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "request_type" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "lgu_id" UUID NOT NULL,
    "office_id" UUID,
    "submitted_by_id" UUID NOT NULL,
    "assigned_to_id" UUID,
    "reviewed_by_id" UUID,
    "approved_by_id" UUID,
    "status" "AssistanceStatus" NOT NULL DEFAULT 'DRAFT',
    "priority" "AssistancePriority" NOT NULL DEFAULT 'NORMAL',
    "requested_amount" DECIMAL(14,2),
    "remarks" TEXT,
    "recommendations" TEXT,
    "target_date" TIMESTAMP(3),
    "submitted_at" TIMESTAMP(3),
    "reviewed_at" TIMESTAMP(3),
    "approved_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assistance_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "request_documents" (
    "id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "label" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "request_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assistance_request_histories" (
    "id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "actor_id" UUID,
    "from_status" "AssistanceStatus",
    "to_status" "AssistanceStatus" NOT NULL,
    "action" TEXT NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assistance_request_histories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "announcements" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'Advisory',
    "priority" "AnnouncementPriority" NOT NULL DEFAULT 'NORMAL',
    "target_region_id" UUID,
    "published_by_id" UUID NOT NULL,
    "is_pinned" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "published_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "announcements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "login_histories" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "username" TEXT NOT NULL,
    "success" BOOLEAN NOT NULL,
    "failure_reason" TEXT,
    "mfa_used" BOOLEAN NOT NULL DEFAULT false,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "login_histories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "permissions_code_key" ON "permissions"("code");

-- CreateIndex
CREATE INDEX "permissions_module_idx" ON "permissions"("module");

-- CreateIndex
CREATE INDEX "role_permissions_permission_id_idx" ON "role_permissions"("permission_id");

-- CreateIndex
CREATE UNIQUE INDEX "role_permissions_role_id_permission_id_key" ON "role_permissions"("role_id", "permission_id");

-- CreateIndex
CREATE INDEX "user_roles_role_id_idx" ON "user_roles"("role_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_roles_user_id_role_id_key" ON "user_roles"("user_id", "role_id");

-- CreateIndex
CREATE UNIQUE INDEX "regions_code_key" ON "regions"("code");

-- CreateIndex
CREATE UNIQUE INDEX "regions_name_key" ON "regions"("name");

-- CreateIndex
CREATE UNIQUE INDEX "provinces_code_key" ON "provinces"("code");

-- CreateIndex
CREATE INDEX "provinces_region_id_idx" ON "provinces"("region_id");

-- CreateIndex
CREATE UNIQUE INDEX "provinces_region_id_name_key" ON "provinces"("region_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "cities_municipalities_code_key" ON "cities_municipalities"("code");

-- CreateIndex
CREATE INDEX "cities_municipalities_province_id_idx" ON "cities_municipalities"("province_id");

-- CreateIndex
CREATE UNIQUE INDEX "cities_municipalities_province_id_name_key" ON "cities_municipalities"("province_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "barangays_code_key" ON "barangays"("code");

-- CreateIndex
CREATE INDEX "barangays_city_municipality_id_idx" ON "barangays"("city_municipality_id");

-- CreateIndex
CREATE UNIQUE INDEX "barangays_city_municipality_id_name_key" ON "barangays"("city_municipality_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "offices_office_code_key" ON "offices"("office_code");

-- CreateIndex
CREATE INDEX "offices_office_level_idx" ON "offices"("office_level");

-- CreateIndex
CREATE INDEX "offices_region_id_idx" ON "offices"("region_id");

-- CreateIndex
CREATE INDEX "offices_province_id_idx" ON "offices"("province_id");

-- CreateIndex
CREATE INDEX "offices_city_municipality_id_idx" ON "offices"("city_municipality_id");

-- CreateIndex
CREATE INDEX "offices_is_active_idx" ON "offices"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "assistance_requests_reference_number_key" ON "assistance_requests"("reference_number");

-- CreateIndex
CREATE INDEX "assistance_requests_lgu_id_idx" ON "assistance_requests"("lgu_id");

-- CreateIndex
CREATE INDEX "assistance_requests_office_id_idx" ON "assistance_requests"("office_id");

-- CreateIndex
CREATE INDEX "assistance_requests_submitted_by_id_idx" ON "assistance_requests"("submitted_by_id");

-- CreateIndex
CREATE INDEX "assistance_requests_assigned_to_id_idx" ON "assistance_requests"("assigned_to_id");

-- CreateIndex
CREATE INDEX "assistance_requests_status_idx" ON "assistance_requests"("status");

-- CreateIndex
CREATE INDEX "assistance_requests_priority_idx" ON "assistance_requests"("priority");

-- CreateIndex
CREATE INDEX "assistance_requests_created_at_idx" ON "assistance_requests"("created_at");

-- CreateIndex
CREATE INDEX "assistance_requests_is_demo_idx" ON "assistance_requests"("is_demo");

-- CreateIndex
CREATE INDEX "request_documents_document_id_idx" ON "request_documents"("document_id");

-- CreateIndex
CREATE UNIQUE INDEX "request_documents_request_id_document_id_key" ON "request_documents"("request_id", "document_id");

-- CreateIndex
CREATE INDEX "assistance_request_histories_request_id_idx" ON "assistance_request_histories"("request_id");

-- CreateIndex
CREATE INDEX "assistance_request_histories_actor_id_idx" ON "assistance_request_histories"("actor_id");

-- CreateIndex
CREATE INDEX "announcements_target_region_id_idx" ON "announcements"("target_region_id");

-- CreateIndex
CREATE INDEX "announcements_published_by_id_idx" ON "announcements"("published_by_id");

-- CreateIndex
CREATE INDEX "announcements_is_active_idx" ON "announcements"("is_active");

-- CreateIndex
CREATE INDEX "announcements_is_pinned_idx" ON "announcements"("is_pinned");

-- CreateIndex
CREATE INDEX "announcements_published_at_idx" ON "announcements"("published_at");

-- CreateIndex
CREATE INDEX "login_histories_user_id_idx" ON "login_histories"("user_id");

-- CreateIndex
CREATE INDEX "login_histories_created_at_idx" ON "login_histories"("created_at");

-- CreateIndex
CREATE INDEX "login_histories_success_idx" ON "login_histories"("success");

-- CreateIndex
CREATE INDEX "lgus_region_id_idx" ON "lgus"("region_id");

-- CreateIndex
CREATE INDEX "lgus_province_id_idx" ON "lgus"("province_id");

-- CreateIndex
CREATE INDEX "lgus_city_municipality_id_idx" ON "lgus"("city_municipality_id");

-- CreateIndex
CREATE INDEX "lgus_barangay_id_idx" ON "lgus"("barangay_id");

-- CreateIndex
CREATE INDEX "lgus_assigned_office_id_idx" ON "lgus"("assigned_office_id");

-- CreateIndex
CREATE INDEX "users_assigned_office_id_idx" ON "users"("assigned_office_id");

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_assigned_office_id_fkey" FOREIGN KEY ("assigned_office_id") REFERENCES "offices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provinces" ADD CONSTRAINT "provinces_region_id_fkey" FOREIGN KEY ("region_id") REFERENCES "regions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cities_municipalities" ADD CONSTRAINT "cities_municipalities_province_id_fkey" FOREIGN KEY ("province_id") REFERENCES "provinces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "barangays" ADD CONSTRAINT "barangays_city_municipality_id_fkey" FOREIGN KEY ("city_municipality_id") REFERENCES "cities_municipalities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offices" ADD CONSTRAINT "offices_region_id_fkey" FOREIGN KEY ("region_id") REFERENCES "regions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offices" ADD CONSTRAINT "offices_province_id_fkey" FOREIGN KEY ("province_id") REFERENCES "provinces"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offices" ADD CONSTRAINT "offices_city_municipality_id_fkey" FOREIGN KEY ("city_municipality_id") REFERENCES "cities_municipalities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lgus" ADD CONSTRAINT "lgus_region_id_fkey" FOREIGN KEY ("region_id") REFERENCES "regions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lgus" ADD CONSTRAINT "lgus_province_id_fkey" FOREIGN KEY ("province_id") REFERENCES "provinces"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lgus" ADD CONSTRAINT "lgus_city_municipality_id_fkey" FOREIGN KEY ("city_municipality_id") REFERENCES "cities_municipalities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lgus" ADD CONSTRAINT "lgus_barangay_id_fkey" FOREIGN KEY ("barangay_id") REFERENCES "barangays"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lgus" ADD CONSTRAINT "lgus_assigned_office_id_fkey" FOREIGN KEY ("assigned_office_id") REFERENCES "offices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistance_requests" ADD CONSTRAINT "assistance_requests_lgu_id_fkey" FOREIGN KEY ("lgu_id") REFERENCES "lgus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistance_requests" ADD CONSTRAINT "assistance_requests_office_id_fkey" FOREIGN KEY ("office_id") REFERENCES "offices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistance_requests" ADD CONSTRAINT "assistance_requests_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistance_requests" ADD CONSTRAINT "assistance_requests_assigned_to_id_fkey" FOREIGN KEY ("assigned_to_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistance_requests" ADD CONSTRAINT "assistance_requests_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistance_requests" ADD CONSTRAINT "assistance_requests_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "request_documents" ADD CONSTRAINT "request_documents_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "assistance_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "request_documents" ADD CONSTRAINT "request_documents_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistance_request_histories" ADD CONSTRAINT "assistance_request_histories_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "assistance_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistance_request_histories" ADD CONSTRAINT "assistance_request_histories_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_target_region_id_fkey" FOREIGN KEY ("target_region_id") REFERENCES "regions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_published_by_id_fkey" FOREIGN KEY ("published_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "login_histories" ADD CONSTRAINT "login_histories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
