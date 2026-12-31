-- Timesheets are split from leave and overtime. Roles keep what they could do:
-- acting on time records included timesheets, and so did viewing them.
UPDATE "access_roles"
SET "permissions" = array_append("permissions", 'MANAGE_TIMESHEETS'::"Permission")
WHERE 'MANAGE_TIME_RECORDS' = ANY ("permissions");

UPDATE "access_roles"
SET "permissions" = array_append("permissions", 'REPORT_TIMESHEETS'::"Permission")
WHERE "permissions" && ARRAY['VIEW_TIME_RECORDS', 'MANAGE_TIME_RECORDS']::"Permission"[]
  AND NOT 'REPORT_TIMESHEETS' = ANY ("permissions");
