-- Leave that is only recorded (conference, jury duty and the like): no balance,
-- accrual or rollover. Additive, with defaults the previous release can ignore.
ALTER TABLE "leave_types"
  ADD COLUMN "trackedOnly" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "requiresDescription" BOOLEAN NOT NULL DEFAULT false;
