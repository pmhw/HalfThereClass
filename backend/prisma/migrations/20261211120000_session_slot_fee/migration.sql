-- 同一天多节课按开始时间分别记课时费（原先 user+course+date 唯一，一天只留一节）
ALTER TABLE "session_incomes" ADD COLUMN "start_time" TEXT NOT NULL DEFAULT '';
ALTER TABLE "profit_records" ADD COLUMN "start_time" TEXT NOT NULL DEFAULT '';

UPDATE "session_incomes"
SET "start_time" = (
  SELECT substr(cs."start_time", 1, 5)
  FROM "course_sessions" cs
  WHERE cs."course_id" = "session_incomes"."course_id"
    AND cs."date" = "session_incomes"."date"
  ORDER BY CASE WHEN cs."status" = 'completed' THEN 0 ELSE 1 END, cs."start_time" ASC, cs."id" ASC
  LIMIT 1
)
WHERE "start_time" = ''
  AND EXISTS (
    SELECT 1 FROM "course_sessions" cs
    WHERE cs."course_id" = "session_incomes"."course_id"
      AND cs."date" = "session_incomes"."date"
  );

UPDATE "profit_records"
SET "start_time" = (
  SELECT si."start_time"
  FROM "session_incomes" si
  WHERE si."id" = "profit_records"."session_income_id"
    AND si."start_time" != ''
  LIMIT 1
)
WHERE "start_time" = ''
  AND "session_income_id" IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM "session_incomes" si
    WHERE si."id" = "profit_records"."session_income_id"
      AND si."start_time" != ''
  );

UPDATE "profit_records"
SET "start_time" = (
  SELECT substr(cs."start_time", 1, 5)
  FROM "course_sessions" cs
  WHERE cs."course_id" = "profit_records"."course_id"
    AND cs."date" = "profit_records"."session_date"
  ORDER BY CASE WHEN cs."status" = 'completed' THEN 0 ELSE 1 END, cs."start_time" ASC, cs."id" ASC
  LIMIT 1
)
WHERE "start_time" = ''
  AND "session_date" IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM "course_sessions" cs
    WHERE cs."course_id" = "profit_records"."course_id"
      AND cs."date" = "profit_records"."session_date"
  );

DROP INDEX IF EXISTS "session_incomes_user_id_course_id_date_key";
CREATE UNIQUE INDEX IF NOT EXISTS "session_incomes_user_id_course_id_date_start_time_key"
  ON "session_incomes"("user_id", "course_id", "date", "start_time");
