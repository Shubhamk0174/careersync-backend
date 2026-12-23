-- CreateEnum
CREATE TYPE "careersync"."content_status" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "careersync"."region_type" AS ENUM ('STATE', 'UNION_TERRITORY');

-- CreateEnum
CREATE TYPE "careersync"."board_category" AS ENUM ('SCHOOL_BOARD', 'TECHNICAL_COUNCIL', 'VOCATIONAL');

-- CreateEnum
CREATE TYPE "careersync"."import_status" AS ENUM ('RUNNING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "careersync"."program_node_type" AS ENUM ('CATEGORY', 'COURSE', 'STREAM', 'TRADE');

-- CreateEnum
CREATE TYPE "careersync"."institution_type" AS ENUM ('SCHOOL', 'POLYTECHNIC', 'ITI', 'PARAMEDICAL', 'COLLEGE', 'UNIVERSITY', 'VOCATIONAL_CENTER');

-- CreateEnum
CREATE TYPE "careersync"."institution_education_level" AS ENUM ('MIDDLE', 'SECONDARY', 'SENIOR_SECONDARY', 'DIPLOMA', 'UNDERGRADUATE', 'VOCATIONAL', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "careersync"."gender_type" AS ENUM ('BOYS', 'GIRLS', 'CO_ED', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "careersync"."stream_data_status" AS ENUM ('CONFIRMED', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "careersync"."career_node_type" AS ENUM ('SECTOR', 'TRACK', 'SUB_TRACK', 'SPECIALIZATION');

-- CreateEnum
CREATE TYPE "careersync"."career_sector_type" AS ENUM ('GOVERNMENT', 'PRIVATE', 'RESEARCH', 'CLINICAL', 'DEFENCE', 'ACADEMIC', 'MIXED');

-- CreateEnum
CREATE TYPE "careersync"."bookmark_entity_type" AS ENUM ('PROGRAM', 'INSTITUTION', 'CAREER_NODE', 'CAREER_ROLE', 'EXAM');

-- CreateEnum
CREATE TYPE "careersync"."membership_tier" AS ENUM ('FREE', 'SILVER', 'GOLD', 'DIAMOND');

-- CreateEnum
CREATE TYPE "careersync"."billing_interval" AS ENUM ('NONE', 'MONTHLY', 'QUARTERLY', 'YEARLY', 'ONE_TIME');

-- CreateEnum
CREATE TYPE "careersync"."subscription_status" AS ENUM ('ACTIVE', 'EXPIRED', 'CANCELLED', 'PENDING');

-- CreateEnum
CREATE TYPE "careersync"."payment_provider" AS ENUM ('RAZORPAY', 'STRIPE', 'MANUAL');

-- CreateTable
CREATE TABLE "careersync"."education_stages" (
    "code" VARCHAR(40) NOT NULL,
    "label" VARCHAR(100) NOT NULL,
    "class_level" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "education_stages_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "careersync"."regions" (
    "id" UUID NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "slug" VARCHAR(120) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "region_type" "careersync"."region_type" NOT NULL,
    "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "regions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "careersync"."districts" (
    "id" UUID NOT NULL,
    "region_id" UUID NOT NULL,
    "slug" VARCHAR(150) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "districts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "careersync"."boards" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "short_name" VARCHAR(60) NOT NULL,
    "category" "careersync"."board_category" NOT NULL DEFAULT 'SCHOOL_BOARD',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "boards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "careersync"."data_import_batches" (
    "id" UUID NOT NULL,
    "source_name" VARCHAR(255) NOT NULL,
    "source_hash" VARCHAR(64) NOT NULL,
    "entity_type" VARCHAR(80) NOT NULL,
    "status" "careersync"."import_status" NOT NULL DEFAULT 'RUNNING',
    "total_rows" INTEGER NOT NULL DEFAULT 0,
    "inserted_rows" INTEGER NOT NULL DEFAULT 0,
    "updated_rows" INTEGER NOT NULL DEFAULT 0,
    "skipped_rows" INTEGER NOT NULL DEFAULT 0,
    "warnings" JSONB NOT NULL DEFAULT '[]',
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "data_import_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "careersync"."education_programs" (
    "id" UUID NOT NULL,
    "parent_id" UUID,
    "slug" VARCHAR(180) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "node_type" "careersync"."program_node_type" NOT NULL,
    "entry_stage_codes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "duration_label" VARCHAR(80),
    "duration_min_months" INTEGER,
    "duration_max_months" INTEGER,
    "description" TEXT,
    "content_status" "careersync"."content_status" NOT NULL DEFAULT 'PUBLISHED',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "education_programs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "careersync"."institutions" (
    "id" UUID NOT NULL,
    "institution_type" "careersync"."institution_type" NOT NULL DEFAULT 'SCHOOL',
    "board_id" UUID NOT NULL,
    "external_id" VARCHAR(100) NOT NULL,
    "school_code" VARCHAR(60),
    "name" VARCHAR(300) NOT NULL,
    "education_level" "careersync"."institution_education_level" NOT NULL DEFAULT 'UNKNOWN',
    "gender_type" "careersync"."gender_type" NOT NULL DEFAULT 'UNKNOWN',
    "region_id" UUID NOT NULL,
    "district_id" UUID,
    "raw_state_name" VARCHAR(150),
    "raw_district_name" VARCHAR(150),
    "address" TEXT,
    "principal_name" VARCHAR(200),
    "website_url" VARCHAR(500),
    "source_url" VARCHAR(500),
    "stream_data_status" "careersync"."stream_data_status" NOT NULL DEFAULT 'UNKNOWN',
    "import_batch_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "institutions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "careersync"."institution_programs" (
    "institution_id" UUID NOT NULL,
    "program_id" UUID NOT NULL,
    "is_verified" BOOLEAN NOT NULL DEFAULT false,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "institution_programs_pkey" PRIMARY KEY ("institution_id","program_id")
);

-- CreateTable
CREATE TABLE "careersync"."career_nodes" (
    "id" UUID NOT NULL,
    "parent_id" UUID,
    "slug" VARCHAR(180) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "depth" INTEGER NOT NULL DEFAULT 0,
    "node_type" "careersync"."career_node_type" NOT NULL,
    "visible_stage_codes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "description" TEXT,
    "content_status" "careersync"."content_status" NOT NULL DEFAULT 'PUBLISHED',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "career_nodes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "careersync"."career_node_stage_guidance" (
    "career_node_id" UUID NOT NULL,
    "stage_code" VARCHAR(40) NOT NULL,
    "summary_override" TEXT,
    "next_step_hint" TEXT,
    "recommended_program_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sort_order" INTEGER,
    "is_highlighted" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "career_node_stage_guidance_pkey" PRIMARY KEY ("career_node_id","stage_code")
);

-- CreateTable
CREATE TABLE "careersync"."career_roles" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(200) NOT NULL,
    "title" VARCHAR(250) NOT NULL,
    "short_code" VARCHAR(40),
    "sector_type" "careersync"."career_sector_type" NOT NULL DEFAULT 'MIXED',
    "service_group" VARCHAR(100),
    "min_qualification_stage_code" VARCHAR(40),
    "summary" TEXT,
    "typical_qualification" TEXT,
    "research_domain" TEXT,
    "engineering_branches" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "recruiting_org" VARCHAR(250),
    "content_status" "careersync"."content_status" NOT NULL DEFAULT 'PUBLISHED',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "career_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "careersync"."career_node_roles" (
    "career_node_id" UUID NOT NULL,
    "career_role_id" UUID NOT NULL,
    "group_label" VARCHAR(150),
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "career_node_roles_pkey" PRIMARY KEY ("career_node_id","career_role_id")
);

-- CreateTable
CREATE TABLE "careersync"."competitive_exams" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(180) NOT NULL,
    "name" VARCHAR(220) NOT NULL,
    "short_name" VARCHAR(80),
    "conducting_body" VARCHAR(180) NOT NULL,
    "min_entry_stage_code" VARCHAR(40),
    "posts_summary" TEXT,
    "indicative_basic_pay_inr" INTEGER,
    "pay_display_text" VARCHAR(120),
    "eligible_branches" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "eligibility_summary" TEXT,
    "content_status" "careersync"."content_status" NOT NULL DEFAULT 'PUBLISHED',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "competitive_exams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "careersync"."career_role_exams" (
    "career_role_id" UUID NOT NULL,
    "exam_id" UUID NOT NULL,
    "notes" VARCHAR(250),

    CONSTRAINT "career_role_exams_pkey" PRIMARY KEY ("career_role_id","exam_id")
);

-- CreateTable
CREATE TABLE "careersync"."program_career_links" (
    "program_id" UUID NOT NULL,
    "career_node_id" UUID NOT NULL,
    "link_note" VARCHAR(250),

    CONSTRAINT "program_career_links_pkey" PRIMARY KEY ("program_id","career_node_id")
);

-- CreateTable
CREATE TABLE "careersync"."exploration_pillars" (
    "id" UUID NOT NULL,
    "code" VARCHAR(60) NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "subtitle" VARCHAR(300) NOT NULL,
    "visible_stage_codes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_paid" BOOLEAN NOT NULL DEFAULT false,
    "min_plan_tier" "careersync"."membership_tier",
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "exploration_pillars_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "careersync"."student_bookmarks" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "entity_type" "careersync"."bookmark_entity_type" NOT NULL,
    "entity_id" UUID NOT NULL,
    "note" VARCHAR(300),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_bookmarks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "careersync"."student_exploration_progress" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "stage_code" VARCHAR(40) NOT NULL,
    "pillar_code" VARCHAR(60) NOT NULL,
    "selected_path" JSONB NOT NULL DEFAULT '{}',
    "last_step" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_exploration_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "careersync"."membership_plans" (
    "id" UUID NOT NULL,
    "tier" "careersync"."membership_tier" NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "tagline" VARCHAR(250) NOT NULL,
    "price_inr_paise" INTEGER NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "billing_interval" "careersync"."billing_interval" NOT NULL DEFAULT 'NONE',
    "applicable_stage_codes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "unlocks_personal_roadmap" BOOLEAN NOT NULL DEFAULT false,
    "is_recommended" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "membership_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "careersync"."plan_features" (
    "id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "feature_key" VARCHAR(80) NOT NULL,
    "label" VARCHAR(200) NOT NULL,
    "is_included" BOOLEAN NOT NULL DEFAULT true,
    "limit_value" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "plan_features_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "careersync"."user_subscriptions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "status" "careersync"."subscription_status" NOT NULL DEFAULT 'PENDING',
    "starts_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3),
    "provider" "careersync"."payment_provider",
    "external_subscription_id" VARCHAR(180),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "education_stages_class_level_key" ON "careersync"."education_stages"("class_level");

-- CreateIndex
CREATE UNIQUE INDEX "regions_code_key" ON "careersync"."regions"("code");

-- CreateIndex
CREATE UNIQUE INDEX "regions_slug_key" ON "careersync"."regions"("slug");

-- CreateIndex
CREATE INDEX "regions_region_type_is_active_idx" ON "careersync"."regions"("region_type", "is_active");

-- CreateIndex
CREATE INDEX "districts_region_id_is_active_idx" ON "careersync"."districts"("region_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "districts_region_id_slug_key" ON "careersync"."districts"("region_id", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "boards_code_key" ON "careersync"."boards"("code");

-- CreateIndex
CREATE INDEX "data_import_batches_entity_type_status_idx" ON "careersync"."data_import_batches"("entity_type", "status");

-- CreateIndex
CREATE UNIQUE INDEX "education_programs_slug_key" ON "careersync"."education_programs"("slug");

-- CreateIndex
CREATE INDEX "education_programs_parent_id_is_active_content_status_sort__idx" ON "careersync"."education_programs"("parent_id", "is_active", "content_status", "sort_order");

-- CreateIndex
CREATE INDEX "institutions_institution_type_education_level_region_id_dis_idx" ON "careersync"."institutions"("institution_type", "education_level", "region_id", "district_id");

-- CreateIndex
CREATE INDEX "institutions_board_id_region_id_district_id_idx" ON "careersync"."institutions"("board_id", "region_id", "district_id");

-- CreateIndex
CREATE INDEX "institutions_gender_type_idx" ON "careersync"."institutions"("gender_type");

-- CreateIndex
CREATE INDEX "institutions_name_idx" ON "careersync"."institutions"("name");

-- CreateIndex
CREATE UNIQUE INDEX "institutions_board_id_external_id_key" ON "careersync"."institutions"("board_id", "external_id");

-- CreateIndex
CREATE INDEX "institution_programs_program_id_idx" ON "careersync"."institution_programs"("program_id");

-- CreateIndex
CREATE UNIQUE INDEX "career_nodes_slug_key" ON "careersync"."career_nodes"("slug");

-- CreateIndex
CREATE INDEX "career_nodes_parent_id_is_active_content_status_sort_order_idx" ON "careersync"."career_nodes"("parent_id", "is_active", "content_status", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "career_roles_slug_key" ON "careersync"."career_roles"("slug");

-- CreateIndex
CREATE INDEX "career_roles_sector_type_is_active_content_status_idx" ON "careersync"."career_roles"("sector_type", "is_active", "content_status");

-- CreateIndex
CREATE INDEX "career_node_roles_career_role_id_idx" ON "careersync"."career_node_roles"("career_role_id");

-- CreateIndex
CREATE UNIQUE INDEX "competitive_exams_slug_key" ON "careersync"."competitive_exams"("slug");

-- CreateIndex
CREATE INDEX "competitive_exams_is_active_content_status_sort_order_idx" ON "careersync"."competitive_exams"("is_active", "content_status", "sort_order");

-- CreateIndex
CREATE INDEX "career_role_exams_exam_id_idx" ON "careersync"."career_role_exams"("exam_id");

-- CreateIndex
CREATE INDEX "program_career_links_career_node_id_idx" ON "careersync"."program_career_links"("career_node_id");

-- CreateIndex
CREATE UNIQUE INDEX "exploration_pillars_code_key" ON "careersync"."exploration_pillars"("code");

-- CreateIndex
CREATE INDEX "exploration_pillars_is_active_sort_order_idx" ON "careersync"."exploration_pillars"("is_active", "sort_order");

-- CreateIndex
CREATE INDEX "student_bookmarks_user_id_entity_type_idx" ON "careersync"."student_bookmarks"("user_id", "entity_type");

-- CreateIndex
CREATE UNIQUE INDEX "student_bookmarks_user_id_entity_type_entity_id_key" ON "careersync"."student_bookmarks"("user_id", "entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "student_exploration_progress_user_id_stage_code_idx" ON "careersync"."student_exploration_progress"("user_id", "stage_code");

-- CreateIndex
CREATE UNIQUE INDEX "student_exploration_progress_user_id_stage_code_pillar_code_key" ON "careersync"."student_exploration_progress"("user_id", "stage_code", "pillar_code");

-- CreateIndex
CREATE UNIQUE INDEX "membership_plans_tier_key" ON "careersync"."membership_plans"("tier");

-- CreateIndex
CREATE INDEX "membership_plans_is_active_sort_order_idx" ON "careersync"."membership_plans"("is_active", "sort_order");

-- CreateIndex
CREATE INDEX "plan_features_plan_id_sort_order_idx" ON "careersync"."plan_features"("plan_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "plan_features_plan_id_feature_key_key" ON "careersync"."plan_features"("plan_id", "feature_key");

-- CreateIndex
CREATE INDEX "user_subscriptions_user_id_status_expires_at_idx" ON "careersync"."user_subscriptions"("user_id", "status", "expires_at");

-- AddForeignKey
ALTER TABLE "careersync"."districts" ADD CONSTRAINT "districts_region_id_fkey" FOREIGN KEY ("region_id") REFERENCES "careersync"."regions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."education_programs" ADD CONSTRAINT "education_programs_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "careersync"."education_programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."institutions" ADD CONSTRAINT "institutions_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "careersync"."boards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."institutions" ADD CONSTRAINT "institutions_region_id_fkey" FOREIGN KEY ("region_id") REFERENCES "careersync"."regions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."institutions" ADD CONSTRAINT "institutions_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "careersync"."districts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."institutions" ADD CONSTRAINT "institutions_import_batch_id_fkey" FOREIGN KEY ("import_batch_id") REFERENCES "careersync"."data_import_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."institution_programs" ADD CONSTRAINT "institution_programs_institution_id_fkey" FOREIGN KEY ("institution_id") REFERENCES "careersync"."institutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."institution_programs" ADD CONSTRAINT "institution_programs_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "careersync"."education_programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."career_nodes" ADD CONSTRAINT "career_nodes_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "careersync"."career_nodes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."career_node_stage_guidance" ADD CONSTRAINT "career_node_stage_guidance_career_node_id_fkey" FOREIGN KEY ("career_node_id") REFERENCES "careersync"."career_nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."career_node_stage_guidance" ADD CONSTRAINT "career_node_stage_guidance_stage_code_fkey" FOREIGN KEY ("stage_code") REFERENCES "careersync"."education_stages"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."career_roles" ADD CONSTRAINT "career_roles_min_qualification_stage_code_fkey" FOREIGN KEY ("min_qualification_stage_code") REFERENCES "careersync"."education_stages"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."career_node_roles" ADD CONSTRAINT "career_node_roles_career_node_id_fkey" FOREIGN KEY ("career_node_id") REFERENCES "careersync"."career_nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."career_node_roles" ADD CONSTRAINT "career_node_roles_career_role_id_fkey" FOREIGN KEY ("career_role_id") REFERENCES "careersync"."career_roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."competitive_exams" ADD CONSTRAINT "competitive_exams_min_entry_stage_code_fkey" FOREIGN KEY ("min_entry_stage_code") REFERENCES "careersync"."education_stages"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."career_role_exams" ADD CONSTRAINT "career_role_exams_career_role_id_fkey" FOREIGN KEY ("career_role_id") REFERENCES "careersync"."career_roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."career_role_exams" ADD CONSTRAINT "career_role_exams_exam_id_fkey" FOREIGN KEY ("exam_id") REFERENCES "careersync"."competitive_exams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."program_career_links" ADD CONSTRAINT "program_career_links_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "careersync"."education_programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."program_career_links" ADD CONSTRAINT "program_career_links_career_node_id_fkey" FOREIGN KEY ("career_node_id") REFERENCES "careersync"."career_nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."student_bookmarks" ADD CONSTRAINT "student_bookmarks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "careersync_auth"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."student_exploration_progress" ADD CONSTRAINT "student_exploration_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "careersync_auth"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."student_exploration_progress" ADD CONSTRAINT "student_exploration_progress_stage_code_fkey" FOREIGN KEY ("stage_code") REFERENCES "careersync"."education_stages"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."plan_features" ADD CONSTRAINT "plan_features_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "careersync"."membership_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."user_subscriptions" ADD CONSTRAINT "user_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "careersync_auth"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."user_subscriptions" ADD CONSTRAINT "user_subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "careersync"."membership_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
