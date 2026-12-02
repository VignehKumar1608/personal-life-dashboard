/*
  Warnings:

  - Added the required column `dueDate` to the `ReminderOccurrence` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "Reminder" ADD COLUMN     "fireTime" TEXT NOT NULL DEFAULT '09:00',
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "offsetsDays" INTEGER[] DEFAULT ARRAY[0]::INTEGER[],
ALTER COLUMN "dueAt" SET DATA TYPE DATE;

-- AlterTable
ALTER TABLE "ReminderOccurrence" ADD COLUMN     "dueDate" DATE NOT NULL;
