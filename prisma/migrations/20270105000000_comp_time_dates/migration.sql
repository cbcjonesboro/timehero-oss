-- One comp time entry may cover several dates, decided by one approval chain.
CREATE TABLE "overtime_log_days" (
    "overtimeLogId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "minutes" INTEGER NOT NULL,

    CONSTRAINT "overtime_log_days_pkey" PRIMARY KEY ("overtimeLogId","date"),
    CONSTRAINT "overtime_log_days_minutes_positive" CHECK ("minutes" > 0)
);

CREATE INDEX "overtime_log_days_date_idx" ON "overtime_log_days"("date");

ALTER TABLE "overtime_log_days" ADD CONSTRAINT "overtime_log_days_overtimeLogId_fkey"
    FOREIGN KEY ("overtimeLogId") REFERENCES "overtime_logs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Every existing entry is its one day.
INSERT INTO "overtime_log_days" ("overtimeLogId", "date", "minutes")
SELECT "id", "date", "minutes" FROM "overtime_logs";

ALTER TABLE "org_settings" ADD COLUMN "compBankingHint" TEXT;
