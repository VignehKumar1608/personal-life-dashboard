-- AlterTable
ALTER TABLE "DocumentVersion" ADD COLUMN     "textEnc" BYTEA,
ADD COLUMN     "textIndexedAt" TIMESTAMP(3);
