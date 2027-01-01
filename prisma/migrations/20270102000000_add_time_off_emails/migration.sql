-- Emails about the employee's own time: a monthly accrual, and where each
-- balance stands when a benefit year opens. Additive only. The new types are
-- deliberately not added to "notificationTypesEnabled": each has its own
-- switch, so the organization's row stays readable by the previous release.
ALTER TYPE "NotificationType" ADD VALUE 'ACCRUAL_ADDED';
ALTER TYPE "NotificationType" ADD VALUE 'YEAR_SUMMARY';

ALTER TABLE "org_settings"
  ADD COLUMN "accrualNoticesEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "yearSummaryEnabled" BOOLEAN NOT NULL DEFAULT true;
