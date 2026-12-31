-- Approved leave on a shared calendar. All additive: the previous release
-- ignores both the columns and the table.
ALTER TABLE "org_settings"
  ADD COLUMN "calendarMailbox" TEXT,
  ADD COLUMN "calendarName" TEXT,
  ADD COLUMN "calendarPostFrom" DATE,
  ADD COLUMN "alertEmail" TEXT;

CREATE TABLE "problems" (
  "key" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "happenedAt" TIMESTAMPTZ NOT NULL,
  "alertedAt" TIMESTAMPTZ,
  CONSTRAINT "problems_pkey" PRIMARY KEY ("key")
);

CREATE TABLE "calendar_posts" (
  "id" TEXT NOT NULL,
  "leaveRequestId" TEXT NOT NULL,
  "startDate" DATE NOT NULL,
  "endDate" DATE NOT NULL,
  "title" TEXT NOT NULL,
  "mailbox" TEXT NOT NULL,
  "calendarName" TEXT,
  "eventId" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "calendar_posts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "calendar_posts_leaveRequestId_startDate_key"
  ON "calendar_posts" ("leaveRequestId", "startDate");
