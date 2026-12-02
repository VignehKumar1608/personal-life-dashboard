-- AlterTable
ALTER TABLE "Device" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "label" TEXT,
ADD COLUMN     "subscription" JSONB;

-- AlterTable
ALTER TABLE "ReminderOccurrence" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0;
