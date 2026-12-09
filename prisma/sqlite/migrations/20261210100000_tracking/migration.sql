-- Xperia fork: application tracking and the profile's structured fields
-- (see the PostgreSQL migration). Only new columns and tables, added in
-- place, so no table is rebuilt: Skill keeps its COLLATE NOCASE.

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN "targetRoles" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "Profile" ADD COLUMN "salaryExpectationMin" INTEGER;
ALTER TABLE "Profile" ADD COLUMN "salaryExpectationTarget" INTEGER;
ALTER TABLE "Profile" ADD COLUMN "salaryCurrency" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Profile" ADD COLUMN "githubUrl" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Profile" ADD COLUMN "portfolioUrl" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Profile" ADD COLUMN "noticePeriod" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Profile" ADD COLUMN "availableFrom" DATETIME;
ALTER TABLE "Profile" ADD COLUMN "workPermit" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "Profile" ADD COLUMN "drivingLicence" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "Skill" ADD COLUMN "level" TEXT;
ALTER TABLE "Skill" ADD COLUMN "years" INTEGER;

-- CreateTable
CREATE TABLE "Contact" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL DEFAULT '',
    "title" TEXT NOT NULL DEFAULT '',
    "company" TEXT NOT NULL DEFAULT '',
    "linkedinUrl" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "relationship" TEXT NOT NULL DEFAULT 'OTHER',
    "lastContactedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "ApplicationContact" (
    "applicationId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "role" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("applicationId", "contactId"),
    CONSTRAINT "ApplicationContact_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ApplicationContact_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- AlterTable
ALTER TABLE "Application" ADD COLUMN "followUps" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Application" ADD COLUMN "channel" TEXT;
ALTER TABLE "Application" ADD COLUMN "referredById" TEXT CONSTRAINT "Application_referredById_fkey" REFERENCES "Contact" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Application" ADD COLUMN "rejectionReason" TEXT;
ALTER TABLE "Application" ADD COLUMN "rejectionNote" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Offer" ADD COLUMN "salaryMin" INTEGER;
ALTER TABLE "Offer" ADD COLUMN "salaryMax" INTEGER;
ALTER TABLE "Offer" ADD COLUMN "salaryCurrency" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Offer" ADD COLUMN "salaryPayments" INTEGER;
ALTER TABLE "Offer" ADD COLUMN "bonus" INTEGER;

-- AlterTable
ALTER TABLE "Interview" ADD COLUMN "thankYouPoints" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Interview" ADD COLUMN "thankYouSentAt" DATETIME;

-- CreateIndex
CREATE INDEX "Contact_company_idx" ON "Contact"("company");

-- CreateIndex
CREATE INDEX "ApplicationContact_contactId_idx" ON "ApplicationContact"("contactId");
