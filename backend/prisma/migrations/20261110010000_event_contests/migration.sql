-- AlterTable
ALTER TABLE "event_moments" ADD COLUMN "contest_slug" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "event_contests" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "title_en" TEXT NOT NULL DEFAULT '',
    "tagline" TEXT NOT NULL DEFAULT '',
    "category" TEXT NOT NULL DEFAULT 'math',
    "grades" TEXT NOT NULL DEFAULT '',
    "duration" TEXT NOT NULL DEFAULT '',
    "question_count" TEXT NOT NULL DEFAULT '',
    "question_type" TEXT NOT NULL DEFAULT '',
    "tags" TEXT NOT NULL DEFAULT '[]',
    "summary" TEXT NOT NULL DEFAULT '',
    "badge" TEXT NOT NULL DEFAULT '',
    "intro" TEXT NOT NULL DEFAULT '',
    "audience" TEXT NOT NULL DEFAULT '',
    "exam_content" TEXT NOT NULL DEFAULT '',
    "milestones" TEXT NOT NULL DEFAULT '[]',
    "awards" TEXT NOT NULL DEFAULT '[]',
    "schedule_md" TEXT NOT NULL DEFAULT '',
    "advice_md" TEXT NOT NULL DEFAULT '',
    "faq" TEXT NOT NULL DEFAULT '[]',
    "register_url" TEXT NOT NULL DEFAULT '',
    "exam_date" TEXT NOT NULL DEFAULT '',
    "end_date" TEXT NOT NULL DEFAULT '',
    "sort" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "event_contests_slug_key" ON "event_contests"("slug");
CREATE INDEX "event_contests_enabled_sort_idx" ON "event_contests"("enabled", "sort");
CREATE INDEX "event_contests_category_idx" ON "event_contests"("category");

-- Link existing moments to contest details
UPDATE "event_moments" SET "contest_slug" = 'amc8' WHERE "badge" = 'AMC8';
UPDATE "event_moments" SET "contest_slug" = 'kangaroo' WHERE "badge" = 'MK';
UPDATE "event_moments" SET "contest_slug" = 'amc10' WHERE "badge" = 'AMC';
UPDATE "event_moments" SET "contest_slug" = 'physics-bowl' WHERE "badge" = 'PB';
UPDATE "event_moments" SET "contest_slug" = 'usaco' WHERE "badge" = 'USACO';
