-- A prorated first year may be rounded to whole days.
ALTER TABLE "leave_policies" ADD COLUMN "roundProratedToDays" BOOLEAN NOT NULL DEFAULT false;
