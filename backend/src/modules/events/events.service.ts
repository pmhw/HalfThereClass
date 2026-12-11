import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/common/prisma/prisma.service';
import { renderMarkdown } from '@/common/markdown';
import { DEFAULT_CONTESTS } from './event-contest.seed';

const STATUS = {
  open: '报名中',
  planned: '计划中',
  closed: '已结束',
} as const;

const CATEGORY = {
  math: '数学',
  science: '科学',
  cs: '计算机',
  ai: '综合/AI',
  other: '其他',
} as const;

type ContestRow = {
  id: number;
  slug: string;
  title: string;
  titleEn: string;
  tagline: string;
  category: string;
  grades: string;
  duration: string;
  questionCount: string;
  questionType: string;
  tags: string;
  summary: string;
  badge: string;
  intro: string;
  audience: string;
  examContent: string;
  milestones: string;
  awards: string;
  scheduleMd: string;
  adviceMd: string;
  faq: string;
  registerUrl: string;
  examDate: string;
  endDate: string;
  sort: number;
  enabled: boolean;
};

@Injectable()
export class EventsService {
  private seedPromise: Promise<void> | null = null;

  constructor(private prisma: PrismaService) {}

  private todayKey() {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  }

  private present(row: {
    id: number;
    title: string;
    subtitle: string;
    category: string;
    grades: string;
    status: string;
    date: string;
    month: number;
    badge: string;
    contestSlug?: string;
    sort: number;
    enabled: boolean;
  }) {
    let status = STATUS[row.status as keyof typeof STATUS] ? row.status : 'planned';
    if (row.date && row.date < this.todayKey()) status = 'closed';
    return {
      id: row.id,
      title: row.title,
      subtitle: row.subtitle || '',
      category: row.category,
      categoryLabel: CATEGORY[row.category as keyof typeof CATEGORY] || CATEGORY.other,
      grades: row.grades || '',
      status,
      statusLabel: STATUS[status as keyof typeof STATUS] || STATUS.planned,
      date: row.date,
      month: row.month,
      badge: row.badge || row.title.slice(0, 4),
      contestSlug: row.contestSlug || '',
      sort: row.sort,
      enabled: row.enabled,
      dateLabel: this.dateLabel(row.date),
      ended: status === 'closed',
    };
  }

  private dateLabel(date: string) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
    if (!m) return date || '';
    return `${Number(m[2])}月${Number(m[3])}日`;
  }

  private parseDate(raw: string, optional = false) {
    const value = String(raw || '').trim();
    if (!value) {
      if (optional) return '';
      throw new BadRequestException('日期格式应为 YYYY-MM-DD');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new BadRequestException('日期格式应为 YYYY-MM-DD');
    }
    return value;
  }

  private parseJsonArray<T>(raw: unknown, fallback: T[] = []): T[] {
    if (Array.isArray(raw)) return raw as T[];
    if (typeof raw !== 'string' || !raw.trim()) return fallback;
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  private contestEnded(row: { examDate?: string; endDate?: string }) {
    const end = String(row.endDate || row.examDate || '').trim();
    return !!(end && /^\d{4}-\d{2}-\d{2}$/.test(end) && end < this.todayKey());
  }

  private presentContest(row: ContestRow, detail = false) {
    const ended = this.contestEnded(row);
    const category = CATEGORY[row.category as keyof typeof CATEGORY] ? row.category : 'other';
    const tags = this.parseJsonArray<string>(row.tags).map((t) => String(t || '').trim()).filter(Boolean);
    const base = {
      id: row.id,
      slug: row.slug,
      title: row.title,
      titleEn: row.titleEn || '',
      tagline: row.tagline || '',
      category,
      categoryLabel: CATEGORY[category as keyof typeof CATEGORY] || CATEGORY.other,
      grades: row.grades || '',
      duration: row.duration || '',
      questionCount: row.questionCount || '',
      questionType: row.questionType || '',
      tags,
      summary: row.summary || '',
      badge: row.badge || row.title.slice(0, 6),
      examDate: row.examDate || '',
      endDate: row.endDate || '',
      registerUrl: row.registerUrl || '',
      sort: row.sort,
      enabled: row.enabled,
      ended,
      status: ended ? 'closed' : 'open',
      statusLabel: ended ? '已结束' : '进行中',
      ctaLabel: ended ? '已结束' : '立即报名',
      ctaDisabled: ended,
    };
    if (!detail) return base;
    const milestones = this.parseJsonArray<{ label?: string; date?: string; key?: string }>(row.milestones)
      .map((item) => ({
        label: String(item?.label || '').trim(),
        date: String(item?.date || '').trim(),
        key: String(item?.key || '').trim(),
        active: String(item?.key || '').trim() === 'exam',
      }))
      .filter((item) => item.label || item.date);
    const awards = this.parseJsonArray<{ name?: string; desc?: string }>(row.awards)
      .map((item) => ({
        name: String(item?.name || '').trim(),
        desc: String(item?.desc || '').trim(),
      }))
      .filter((item) => item.name || item.desc);
    const faq = this.parseJsonArray<{ q?: string; a?: string }>(row.faq)
      .map((item) => ({
        q: String(item?.q || '').trim(),
        a: String(item?.a || '').trim(),
      }))
      .filter((item) => item.q || item.a);
    return {
      ...base,
      intro: row.intro || '',
      audience: row.audience || '',
      examContent: row.examContent || '',
      milestones,
      awards,
      scheduleMd: row.scheduleMd || '',
      scheduleHtml: renderMarkdown(row.scheduleMd || ''),
      adviceMd: row.adviceMd || '',
      adviceHtml: renderMarkdown(row.adviceMd || ''),
      faq,
      tabs: [
        { id: 'intro', label: '赛事介绍' },
        { id: 'schedule', label: '考试安排' },
        { id: 'awards', label: '奖项设置' },
        { id: 'advice', label: '备考建议' },
        { id: 'faq', label: '常见问题' },
      ],
    };
  }

  private async ensureContestsSeeded() {
    if (!this.seedPromise) {
      this.seedPromise = (async () => {
        const count = await this.prisma.eventContest.count();
        if (count > 0) return;
        for (const item of DEFAULT_CONTESTS) {
          await this.prisma.eventContest.create({
            data: {
              slug: item.slug,
              title: item.title,
              titleEn: item.titleEn,
              tagline: item.tagline,
              category: item.category,
              grades: item.grades,
              duration: item.duration,
              questionCount: item.questionCount,
              questionType: item.questionType,
              tags: JSON.stringify(item.tags),
              summary: item.summary,
              badge: item.badge,
              intro: item.intro,
              audience: item.audience,
              examContent: item.examContent,
              milestones: JSON.stringify(item.milestones),
              awards: JSON.stringify(item.awards),
              scheduleMd: item.scheduleMd,
              adviceMd: item.adviceMd,
              faq: JSON.stringify(item.faq),
              registerUrl: item.registerUrl,
              examDate: item.examDate,
              endDate: item.endDate,
              sort: item.sort,
              enabled: true,
            },
          });
        }
      })().catch((err) => {
        this.seedPromise = null;
        throw err;
      });
    }
    await this.seedPromise;
  }

  async publicMoments(query: { month?: string; grade?: string; limit?: string; upcoming?: string } = {}) {
    const month = query.month ? Number(query.month) : 0;
    const grade = String(query.grade || '').trim();
    const upcoming = query.upcoming === '1' || query.upcoming === 'true';
    const limit = Math.min(20, Math.max(0, Number(query.limit) || 0));
    const rows = await this.prisma.eventMoment.findMany({
      where: {
        enabled: true,
        ...(month >= 1 && month <= 12 ? { month } : {}),
      },
      orderBy: [{ date: 'asc' }, { sort: 'asc' }, { id: 'asc' }],
    });
    let list = rows
      .map((row) => this.present(row))
      .filter((row) => {
        if (!grade || grade === '全部') return true;
        return !row.grades || row.grades.includes(grade) || row.grades === grade;
      });
    if (upcoming) {
      const key = this.todayKey();
      const future = list.filter((row) => row.date >= key);
      list = future.length ? future : list.slice(-Math.max(limit || 3, 3));
    }
    if (limit > 0) list = list.slice(0, limit);
    return { list, months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] };
  }

  async adminList() {
    const rows = await this.prisma.eventMoment.findMany({
      orderBy: [{ date: 'asc' }, { sort: 'asc' }, { id: 'asc' }],
    });
    await this.ensureContestsSeeded();
    const contests = await this.prisma.eventContest.findMany({
      orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      select: { slug: true, title: true, badge: true },
    });
    return {
      list: rows.map((row) => this.present(row)),
      statusOptions: Object.entries(STATUS).map(([value, label]) => ({ value, label })),
      categoryOptions: Object.entries(CATEGORY).map(([value, label]) => ({ value, label })),
      contestOptions: contests.map((c) => ({
        value: c.slug,
        label: `${c.badge || c.slug} · ${c.title}`,
      })),
    };
  }

  async save(body: any) {
    const title = String(body?.title || '').trim();
    if (!title) throw new BadRequestException('请填写比赛名称');
    const date = this.parseDate(body?.date);
    const month = Number(date.slice(5, 7));
    const status = ['open', 'planned', 'closed'].includes(body?.status) ? body.status : 'planned';
    const category = ['math', 'science', 'cs', 'ai', 'other'].includes(body?.category)
      ? body.category
      : 'math';
    const data = {
      title,
      subtitle: String(body?.subtitle || '').trim(),
      category,
      grades: String(body?.grades || '').trim(),
      status,
      date,
      month,
      badge: String(body?.badge || '').trim().slice(0, 12),
      contestSlug: String(body?.contestSlug || '').trim().slice(0, 40),
      sort: Number.isFinite(Number(body?.sort)) ? Number(body.sort) : 0,
      enabled: body?.enabled === false || body?.enabled === 0 || body?.enabled === '0' ? false : true,
    };
    const id = Number(body?.id);
    if (id) {
      const exists = await this.prisma.eventMoment.findUnique({ where: { id } });
      if (!exists) throw new NotFoundException('赛事时刻不存在');
      const row = await this.prisma.eventMoment.update({ where: { id }, data });
      return this.present(row);
    }
    const row = await this.prisma.eventMoment.create({ data });
    return this.present(row);
  }

  async remove(id: number) {
    const exists = await this.prisma.eventMoment.findUnique({ where: { id } });
    if (!exists) throw new NotFoundException('赛事时刻不存在');
    await this.prisma.eventMoment.delete({ where: { id } });
    return { ok: true };
  }

  async publicContests(query: { category?: string } = {}) {
    await this.ensureContestsSeeded();
    const category = String(query.category || '').trim();
    const rows = await this.prisma.eventContest.findMany({
      where: {
        enabled: true,
        ...(category && category !== 'all' ? { category } : {}),
      },
      orderBy: [{ sort: 'asc' }, { id: 'asc' }],
    });
    return {
      list: rows.map((row) => this.presentContest(row, false)),
      categoryOptions: Object.entries(CATEGORY).map(([value, label]) => ({ value, label })),
    };
  }

  async publicContestDetail(slugOrId: string) {
    await this.ensureContestsSeeded();
    const key = String(slugOrId || '').trim();
    if (!key) throw new NotFoundException('竞赛不存在');
    const row = /^\d+$/.test(key)
      ? await this.prisma.eventContest.findFirst({ where: { id: Number(key), enabled: true } })
      : await this.prisma.eventContest.findFirst({ where: { slug: key, enabled: true } });
    if (!row) throw new NotFoundException('竞赛不存在或未启用');
    return this.presentContest(row, true);
  }

  async adminContests() {
    await this.ensureContestsSeeded();
    const rows = await this.prisma.eventContest.findMany({
      orderBy: [{ sort: 'asc' }, { id: 'asc' }],
    });
    return {
      list: rows.map((row) => this.presentContest(row, true)),
      categoryOptions: Object.entries(CATEGORY).map(([value, label]) => ({ value, label })),
      templates: DEFAULT_CONTESTS.map((item) => ({
        slug: item.slug,
        title: item.title,
        badge: item.badge,
      })),
    };
  }

  async contestTemplate(slug: string) {
    const item = DEFAULT_CONTESTS.find((row) => row.slug === slug);
    if (!item) throw new NotFoundException('没有该模板');
    return {
      ...item,
      tags: [...item.tags],
      milestones: item.milestones.map((m) => ({ ...m })),
      awards: item.awards.map((a) => ({ ...a })),
      faq: item.faq.map((f) => ({ ...f })),
    };
  }

  async saveContest(body: any) {
    const slug = String(body?.slug || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
    if (!slug) throw new BadRequestException('请填写标识 slug（英文/数字/短横线）');
    const title = String(body?.title || '').trim();
    if (!title) throw new BadRequestException('请填写竞赛名称');
    const category = ['math', 'science', 'cs', 'ai', 'other'].includes(body?.category)
      ? body.category
      : 'math';
    const tags = Array.isArray(body?.tags)
      ? body.tags.map((t: any) => String(t || '').trim()).filter(Boolean)
      : String(body?.tags || '')
          .split(/[,，]/)
          .map((t) => t.trim())
          .filter(Boolean);
    const milestones = Array.isArray(body?.milestones)
      ? body.milestones
          .map((item: any) => ({
            label: String(item?.label || '').trim(),
            date: String(item?.date || '').trim(),
            key: String(item?.key || '').trim(),
          }))
          .filter((item: any) => item.label || item.date)
      : [];
    const awards = Array.isArray(body?.awards)
      ? body.awards
          .map((item: any) => ({
            name: String(item?.name || '').trim(),
            desc: String(item?.desc || '').trim(),
          }))
          .filter((item: any) => item.name || item.desc)
      : [];
    const faq = Array.isArray(body?.faq)
      ? body.faq
          .map((item: any) => ({
            q: String(item?.q || '').trim(),
            a: String(item?.a || '').trim(),
          }))
          .filter((item: any) => item.q || item.a)
      : [];
    const data = {
      slug,
      title,
      titleEn: String(body?.titleEn || '').trim(),
      tagline: String(body?.tagline || '').trim(),
      category,
      grades: String(body?.grades || '').trim(),
      duration: String(body?.duration || '').trim(),
      questionCount: String(body?.questionCount || '').trim(),
      questionType: String(body?.questionType || '').trim(),
      tags: JSON.stringify(tags),
      summary: String(body?.summary || '').trim(),
      badge: String(body?.badge || '').trim().slice(0, 16),
      intro: String(body?.intro || '').trim(),
      audience: String(body?.audience || '').trim(),
      examContent: String(body?.examContent || '').trim(),
      milestones: JSON.stringify(milestones),
      awards: JSON.stringify(awards),
      scheduleMd: String(body?.scheduleMd || ''),
      adviceMd: String(body?.adviceMd || ''),
      faq: JSON.stringify(faq),
      registerUrl: String(body?.registerUrl || '').trim(),
      examDate: this.parseDate(body?.examDate, true),
      endDate: this.parseDate(body?.endDate, true),
      sort: Number.isFinite(Number(body?.sort)) ? Number(body.sort) : 0,
      enabled: body?.enabled === false || body?.enabled === 0 || body?.enabled === '0' ? false : true,
    };
    const id = Number(body?.id);
    if (id) {
      const exists = await this.prisma.eventContest.findUnique({ where: { id } });
      if (!exists) throw new NotFoundException('竞赛不存在');
      const clash = await this.prisma.eventContest.findFirst({
        where: { slug, id: { not: id } },
      });
      if (clash) throw new BadRequestException('slug 已被其他竞赛占用');
      const row = await this.prisma.eventContest.update({ where: { id }, data });
      return this.presentContest(row, true);
    }
    const clash = await this.prisma.eventContest.findUnique({ where: { slug } });
    if (clash) throw new BadRequestException('slug 已存在');
    const row = await this.prisma.eventContest.create({ data });
    return this.presentContest(row, true);
  }

  async removeContest(id: number) {
    const exists = await this.prisma.eventContest.findUnique({ where: { id } });
    if (!exists) throw new NotFoundException('竞赛不存在');
    await this.prisma.eventContest.delete({ where: { id } });
    return { ok: true };
  }
}
