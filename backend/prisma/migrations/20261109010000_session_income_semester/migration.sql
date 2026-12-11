-- 授课收入 / 签到补学期字段（按学期汇总累计授课）
ALTER TABLE "session_incomes" ADD COLUMN "semester_id" INTEGER;
CREATE INDEX "session_incomes_semester_id_idx" ON "session_incomes"("semester_id");

ALTER TABLE "check_ins" ADD COLUMN "semester_id" INTEGER;
CREATE INDEX "check_ins_semester_id_idx" ON "check_ins"("semester_id");

-- 优先用课表课次上的学期
UPDATE "session_incomes"
SET "semester_id" = (
  SELECT cs."semester_id"
  FROM "course_sessions" cs
  WHERE cs."course_id" = "session_incomes"."course_id"
    AND cs."date" = "session_incomes"."date"
  ORDER BY cs."id" ASC
  LIMIT 1
)
WHERE "semester_id" IS NULL;

UPDATE "session_incomes"
SET "semester_id" = (
  SELECT s."id"
  FROM "semesters" s
  WHERE "session_incomes"."date" >= s."start_date"
    AND "session_incomes"."date" <= s."end_date"
  ORDER BY s."id" DESC
  LIMIT 1
)
WHERE "semester_id" IS NULL;

UPDATE "check_ins"
SET "semester_id" = (
  SELECT cs."semester_id"
  FROM "course_sessions" cs
  WHERE cs."course_id" = "check_ins"."course_id"
    AND cs."date" = "check_ins"."date"
  ORDER BY cs."id" ASC
  LIMIT 1
)
WHERE "semester_id" IS NULL;

UPDATE "check_ins"
SET "semester_id" = (
  SELECT s."id"
  FROM "semesters" s
  WHERE "check_ins"."date" >= s."start_date"
    AND "check_ins"."date" <= s."end_date"
  ORDER BY s."id" DESC
  LIMIT 1
)
WHERE "semester_id" IS NULL;
