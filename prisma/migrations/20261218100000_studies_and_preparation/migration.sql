-- AlterTable
ALTER TABLE "AgentCandidate" ADD COLUMN     "odds" INTEGER;

-- AlterTable
ALTER TABLE "Posting" ADD COLUMN     "atsRef" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "closedAt" TIMESTAMP(3),
ADD COLUMN     "openCheckedAt" TIMESTAMP(3),
ADD COLUMN     "openState" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "signals" JSONB;

-- CreateTable
CREATE TABLE "Preparation" (
    "id" TEXT NOT NULL,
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
    "readyAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "filledAt" TIMESTAMP(3),
    "snoozedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Preparation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Question" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "applicationId" TEXT,
    "contentEnc" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "level" TEXT NOT NULL DEFAULT '',
    "factId" TEXT,
    "answeredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Question_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Preparation_applicationId_key" ON "Preparation"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "Question_key_key" ON "Question"("key");

-- CreateIndex
CREATE INDEX "Question_applicationId_idx" ON "Question"("applicationId");

-- AddForeignKey
ALTER TABLE "Preparation" ADD CONSTRAINT "Preparation_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;
