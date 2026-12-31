-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'HOLIDAY_COMP';

-- AlterTable
ALTER TABLE "employees" ADD COLUMN     "workWeekId" TEXT;

-- AlterTable
ALTER TABLE "org_settings" ADD COLUMN     "holidayCompFrom" DATE;

-- CreateTable
CREATE TABLE "work_weeks" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "days" INTEGER[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "work_weeks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "work_weeks_name_key" ON "work_weeks"("name");

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_workWeekId_fkey" FOREIGN KEY ("workWeekId") REFERENCES "work_weeks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

