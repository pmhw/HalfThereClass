-- CreateTable
CREATE TABLE "event_moments" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "subtitle" TEXT NOT NULL DEFAULT '',
    "category" TEXT NOT NULL DEFAULT 'math',
    "grades" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'planned',
    "date" TEXT NOT NULL,
    "month" INTEGER NOT NULL,
    "badge" TEXT NOT NULL DEFAULT '',
    "sort" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "event_moments_month_enabled_sort_idx" ON "event_moments"("month", "enabled", "sort");
CREATE INDEX "event_moments_date_idx" ON "event_moments"("date");

-- Seed sample moments matching design
INSERT INTO "event_moments" ("title", "subtitle", "category", "grades", "status", "date", "month", "badge", "sort", "enabled") VALUES
('AMC8 数学竞赛', '美国数学竞赛初级', 'math', 'G6-8', 'open', '2026-01-22', 1, 'AMC8', 10, 1),
('Math Kangaroo', '袋鼠数学思维挑战', 'math', 'G3-10', 'planned', '2026-03-19', 3, 'MK', 20, 1),
('AMC10 / AMC12', '美国高中数学竞赛', 'math', 'G9-12', 'planned', '2026-11-06', 11, 'AMC', 30, 1),
('物理碗 Physics Bowl', '北美物理学科竞赛', 'science', 'G9-12', 'planned', '2026-04-15', 4, 'PB', 40, 1),
('USACO 公开赛', '美国信息学奥赛', 'cs', 'G6-12', 'open', '2026-02-10', 2, 'USACO', 50, 1);
