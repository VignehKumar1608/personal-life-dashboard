-- CreateTable
CREATE TABLE "AssistantExchange" (
    "id" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "caveats" TEXT[],
    "toolTrace" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantExchange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AssistantExchange_createdAt_idx" ON "AssistantExchange"("createdAt");
