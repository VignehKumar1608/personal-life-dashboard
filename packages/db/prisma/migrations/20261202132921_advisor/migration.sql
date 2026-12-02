-- CreateEnum
CREATE TYPE "RecommendationStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'DISMISSED');

-- CreateTable
CREATE TABLE "AdvisorRecommendation" (
    "id" TEXT NOT NULL,
    "question" TEXT,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "body" JSONB NOT NULL,
    "toolTrace" JSONB NOT NULL DEFAULT '[]',
    "source" TEXT NOT NULL DEFAULT 'ai',
    "status" "RecommendationStatus" NOT NULL DEFAULT 'DRAFT',
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdvisorRecommendation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AdvisorRecommendation_createdAt_idx" ON "AdvisorRecommendation"("createdAt");
