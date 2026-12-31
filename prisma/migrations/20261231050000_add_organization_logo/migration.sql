CREATE TABLE "org_logo" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "contentType" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "org_logo_pkey" PRIMARY KEY ("id")
);
