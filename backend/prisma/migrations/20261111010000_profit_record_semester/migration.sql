-- profit_records 补学期字段（schema 已有，生产库漏迁）
ALTER TABLE "profit_records" ADD COLUMN "semester_id" INTEGER;
CREATE INDEX "profit_records_semester_id_idx" ON "profit_records"("semester_id");

-- 优先：关联 session_incomes.semester_id
UPDATE "profit_records"
SET "semester_id" = (
  SELECT si."semester_id"
  FROM "session_incomes" si
  WHERE si."id" = "profit_records"."session_income_id"
  LIMIT 1
)
WHERE "semester_id" IS NULL
  AND "session_income_id" IS NOT NULL;

-- 其次：课表课次上的学期
UPDATE "profit_records"
SET "semester_id" = (
  SELECT cs."semester_id"
  FROM "course_sessions" cs
  WHERE cs."course_id" = "profit_records"."course_id"
    AND cs."date" = "profit_records"."session_date"
  ORDER BY cs."id" ASC
  LIMIT 1
)
WHERE "semester_id" IS NULL
  AND "session_date" IS NOT NULL;

-- 再次：按日期落入学期区间
UPDATE "profit_records"
SET "semester_id" = (
  SELECT s."id"
  FROM "semesters" s
  WHERE "profit_records"."session_date" >= s."start_date"
    AND "profit_records"."session_date" <= s."end_date"
  ORDER BY s."id" DESC
  LIMIT 1
)
WHERE "semester_id" IS NULL
  AND "session_date" IS NOT NULL;
