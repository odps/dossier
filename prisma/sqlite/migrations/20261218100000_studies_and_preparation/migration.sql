-- AlterTable
ALTER TABLE "AgentCandidate" ADD COLUMN "odds" INTEGER;

-- AlterTable
ALTER TABLE "Posting" ADD COLUMN "atsRef" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Posting" ADD COLUMN "closedAt" DATETIME;
ALTER TABLE "Posting" ADD COLUMN "openCheckedAt" DATETIME;
ALTER TABLE "Posting" ADD COLUMN "openState" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Posting" ADD COLUMN "signals" JSONB;

-- CreateTable
CREATE TABLE "Preparation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "applicationId" TEXT NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'queued',
    "odds" INTEGER,
    "reviewEnc" TEXT,
    "reviewedWith" TEXT NOT NULL DEFAULT '',
    "formSource" TEXT NOT NULL DEFAULT '',
    "formUrl" TEXT NOT NULL DEFAULT '',
    "formHash" TEXT NOT NULL DEFAULT '',
    "formFields" JSONB,
    "answersEnc" TEXT,
    "answeredWith" TEXT NOT NULL DEFAULT '',
    "error" TEXT,
    "readyAt" DATETIME,
    "approvedAt" DATETIME,
    "filledAt" DATETIME,
    "snoozedUntil" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Preparation_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Question" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "applicationId" TEXT,
    "contentEnc" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "level" TEXT NOT NULL DEFAULT '',
    "factId" TEXT,
    "answeredAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Question_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "Preparation_applicationId_key" ON "Preparation"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "Question_key_key" ON "Question"("key");

-- CreateIndex
CREATE INDEX "Question_applicationId_idx" ON "Question"("applicationId");
