-- Comp time given to chosen people for an event, posted on the event's date.
ALTER TYPE "Permission" ADD VALUE 'MANAGE_COMP_GRANTS' AFTER 'MANAGE_LEDGER';

CREATE TABLE "comp_grants" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "minutes" INTEGER NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMPTZ(3),

    CONSTRAINT "comp_grants_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "comp_grants_minutes_positive" CHECK ("minutes" > 0)
);

CREATE TABLE "comp_grant_recipients" (
    "grantId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "postedAt" TIMESTAMPTZ(3),

    CONSTRAINT "comp_grant_recipients_pkey" PRIMARY KEY ("grantId","employeeId")
);

CREATE INDEX "comp_grants_date_idx" ON "comp_grants"("date");
CREATE INDEX "comp_grant_recipients_employeeId_idx" ON "comp_grant_recipients"("employeeId");

ALTER TABLE "comp_grant_recipients" ADD CONSTRAINT "comp_grant_recipients_grantId_fkey"
    FOREIGN KEY ("grantId") REFERENCES "comp_grants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "comp_grant_recipients" ADD CONSTRAINT "comp_grant_recipients_employeeId_fkey"
    FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;
