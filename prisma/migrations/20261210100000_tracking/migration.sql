-- Xperia fork: application tracking and the profile's structured fields.
-- Contacts and referrals, the application's channel, the follow-up sequence,
-- No response and why it was rejected, thank-you notes after each round,
-- the offer's salary as figures, skill levels and the profile's job
-- preferences. Only new columns, types and tables: nothing existing changes.
-- NO_RESPONSE isn't used in this migration, so adding it works inside the
-- transaction scripts/termux/start.ts wraps each migration in.

-- CreateEnum
CREATE TYPE "SkillLevel" AS ENUM ('BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT');

-- CreateEnum
CREATE TYPE "ApplicationChannel" AS ENUM ('PORTAL', 'COMPANY_SITE', 'REFERRAL', 'RECRUITER', 'NETWORK', 'AGENT', 'OTHER');

-- CreateEnum
CREATE TYPE "RejectionReason" AS ENUM ('POSITION_FILLED', 'NOT_ENOUGH_EXPERIENCE', 'SALARY', 'LOCATION', 'NO_REASON_GIVEN', 'OTHER');

-- CreateEnum
CREATE TYPE "ContactRelationship" AS ENUM ('RECRUITER', 'HIRING_MANAGER', 'EMPLOYEE', 'REFERRER', 'FORMER_COLLEAGUE', 'OTHER');

-- AlterEnum
ALTER TYPE "ApplicationStatus" ADD VALUE 'NO_RESPONSE';

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN     "availableFrom" DATE,
ADD COLUMN     "drivingLicence" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "githubUrl" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "noticePeriod" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "portfolioUrl" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "salaryCurrency" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "salaryExpectationMin" INTEGER,
ADD COLUMN     "salaryExpectationTarget" INTEGER,
ADD COLUMN     "targetRoles" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "workPermit" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "Skill" ADD COLUMN     "level" "SkillLevel",
ADD COLUMN     "years" INTEGER;

-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "channel" "ApplicationChannel",
ADD COLUMN     "followUps" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "referredById" TEXT,
ADD COLUMN     "rejectionNote" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "rejectionReason" "RejectionReason";

-- AlterTable
ALTER TABLE "Offer" ADD COLUMN     "bonus" INTEGER,
ADD COLUMN     "salaryCurrency" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "salaryMax" INTEGER,
ADD COLUMN     "salaryMin" INTEGER,
ADD COLUMN     "salaryPayments" INTEGER;

-- AlterTable
ALTER TABLE "Interview" ADD COLUMN     "thankYouPoints" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "thankYouSentAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Contact" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "title" TEXT NOT NULL DEFAULT '',
    "company" TEXT NOT NULL DEFAULT '',
    "linkedinUrl" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "relationship" "ContactRelationship" NOT NULL DEFAULT 'OTHER',
    "lastContactedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicationContact" (
    "applicationId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "role" "ContactRelationship",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApplicationContact_pkey" PRIMARY KEY ("applicationId","contactId")
);

-- CreateIndex
CREATE INDEX "Contact_company_idx" ON "Contact"("company");

-- CreateIndex
CREATE INDEX "ApplicationContact_contactId_idx" ON "ApplicationContact"("contactId");

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_referredById_fkey" FOREIGN KEY ("referredById") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationContact" ADD CONSTRAINT "ApplicationContact_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationContact" ADD CONSTRAINT "ApplicationContact_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;
