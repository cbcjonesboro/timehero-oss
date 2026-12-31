-- A new enum value cannot be used in the transaction that adds it, so roles are
-- updated in the next migration.
ALTER TYPE "Permission" ADD VALUE 'MANAGE_TIMESHEETS' AFTER 'MANAGE_TIME_RECORDS';
