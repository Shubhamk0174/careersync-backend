-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "careersync";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "careersync_auth";

-- CreateEnum
CREATE TYPE "careersync_auth"."user_role" AS ENUM ('STUDENT');

-- CreateEnum
CREATE TYPE "careersync_auth"."otp_channel" AS ENUM ('EMAIL', 'PHONE');

-- CreateTable
CREATE TABLE "careersync_auth"."users" (
    "id" UUID NOT NULL,
    "email" VARCHAR(254),
    "phone" VARCHAR(20),
    "google_id" VARCHAR(255),
    "role" "careersync_auth"."user_role" NOT NULL DEFAULT 'STUDENT',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "email_verified" BOOLEAN NOT NULL DEFAULT false,
    "phone_verified" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "careersync_auth"."otp_verifications" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "channel" "careersync_auth"."otp_channel" NOT NULL,
    "target" VARCHAR(254) NOT NULL,
    "code_hash" VARCHAR(128) NOT NULL,
    "salt" VARCHAR(64) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 5,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "invalidated_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "otp_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "careersync_auth"."refresh_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" VARCHAR(128) NOT NULL,
    "family_id" UUID NOT NULL,
    "replaced_by_id" UUID,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "user_agent" VARCHAR(512),
    "ip_address" VARCHAR(64),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "careersync"."student_profiles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "full_name" VARCHAR(150) NOT NULL,
    "date_of_birth" DATE NOT NULL,
    "class_level" INTEGER NOT NULL,
    "school_name" VARCHAR(200) NOT NULL,
    "board" VARCHAR(100),
    "school_city" VARCHAR(100),
    "school_state" VARCHAR(100),
    "preferred_language" VARCHAR(50),
    "profile_image_url" VARCHAR(500),
    "academic_interests" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "career_interests" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "onboarding_completed" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "careersync_auth"."users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_key" ON "careersync_auth"."users"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "users_google_id_key" ON "careersync_auth"."users"("google_id");

-- CreateIndex
CREATE INDEX "otp_verifications_channel_target_created_at_idx" ON "careersync_auth"."otp_verifications"("channel", "target", "created_at");

-- CreateIndex
CREATE INDEX "otp_verifications_expires_at_idx" ON "careersync_auth"."otp_verifications"("expires_at");

-- CreateIndex
CREATE INDEX "otp_verifications_user_id_idx" ON "careersync_auth"."otp_verifications"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "careersync_auth"."refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_tokens_user_id_idx" ON "careersync_auth"."refresh_tokens"("user_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_family_id_idx" ON "careersync_auth"."refresh_tokens"("family_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_expires_at_idx" ON "careersync_auth"."refresh_tokens"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "student_profiles_user_id_key" ON "careersync"."student_profiles"("user_id");

-- AddForeignKey
ALTER TABLE "careersync_auth"."otp_verifications" ADD CONSTRAINT "otp_verifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "careersync_auth"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync_auth"."refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "careersync_auth"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "careersync"."student_profiles" ADD CONSTRAINT "student_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "careersync_auth"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
