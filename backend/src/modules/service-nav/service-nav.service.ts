import { BadRequestException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { PrismaService } from '@/common/prisma/prisma.service';
import { renderMarkdown } from '@/common/markdown';

const UNIFIED_GROUP = '夏校冬校';
const LEGACY_GROUPS = ['夏校', '冬校'];
const CAMP_TITLE = 'AI科研与跨学科创新实践营';
const CAMP_SUB = '3 天 · 6 小时 · 点击查看完整方案';
const CAMP_URL = '/m/camp';

@Injectable()
export class ServiceNavService implements OnModuleInit {
  constructor(private prisma: PrismaService) {}

  async onModuleInit() {
    await this.ensureTables();
    await this.ensureDefaults();
    await this.mergeLegacyCampGroups();
    await this.ensureCampSeed();
  }

  private async ensureTables() {
    try {
      await this.prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "service_nav_groups" (
        "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
        "name" TEXT NOT NULL,
        "sort" INTEGER NOT NULL DEFAULT 0,
        "enabled" BOOLEAN NOT NULL DEFAULT true,
        "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`);
      await this.prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "service_nav_links" (
        "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
        "group_id" INTEGER NOT NULL,
        "title" TEXT NOT NULL,
        "type" TEXT NOT NULL DEFAULT 'link',
        "url" TEXT NOT NULL DEFAULT '',
        "content" TEXT NOT NULL DEFAULT '',
        "cover" TEXT NOT NULL DEFAULT '',
        "subtitle" TEXT NOT NULL DEFAULT '',
        "sort" INTEGER NOT NULL DEFAULT 0,
        "enabled" BOOLEAN NOT NULL DEFAULT true,
        "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "service_nav_links_group_id_fkey"
          FOREIGN KEY ("group_id") REFERENCES "service_nav_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE
      )`);
      await this.prisma.$executeRawUnsafe(
        'CREATE INDEX IF NOT EXISTS "service_nav_links_group_id_idx" ON "service_nav_links"("group_id")',
      );
      const alters = [
        `ALTER TABLE "service_nav_links" ADD COLUMN "type" TEXT NOT NULL DEFAULT 'link'`,
        `ALTER TABLE "service_nav_links" ADD COLUMN "content" TEXT NOT NULL DEFAULT ''`,
        `ALTER TABLE "service_nav_links" ADD COLUMN "cover" TEXT NOT NULL DEFAULT ''`,
      ];
      for (const sql of alters) {
        try {
          await this.prisma.$executeRawUnsafe(sql);
        } catch {
          /* column may already exist */
        }
      }
    } catch {
      /* ignore */
    }
  }

  private async ensureDefaults() {
    const count = await this.prisma.serviceNavGroup.count();
    if (count > 0) return;
    await this.prisma.serviceNavGroup.create({
      data: { name: UNIFIED_GROUP, sort: 0, enabled: true },
    });
  }

  /** 旧数据「夏校」「冬校」合并为一个分类「夏校冬校」 */
  private async mergeLegacyCampGroups() {
    try {
      let target = await this.prisma.serviceNavGroup.findFirst({ where: { name: UNIFIED_GROUP } });
      if (!target) {
        const summer = await this.prisma.serviceNavGroup.findFirst({ where: { name: '夏校' } });
        if (summer) {
          target = await this.prisma.serviceNavGroup.update({
            where: { id: summer.id },
            data: { name: UNIFIED_GROUP, sort: 0, enabled: true },
          });
        } else {
          target = await this.prisma.serviceNavGroup.create({
            data: { name: UNIFIED_GROUP, sort: 0, enabled: true },
          });
        }
      }

      for (const name of LEGACY_GROUPS) {
        const legacy = await this.prisma.serviceNavGroup.findFirst({ where: { name } });
        if (!legacy || legacy.id === target.id) continue;
        const links = await this.prisma.serviceNavLink.findMany({ where: { groupId: legacy.id } });
        for (const link of links) {
          const dup = await this.prisma.serviceNavLink.findFirst({
            where: { groupId: target.id, title: link.title },
          });
          if (dup) {
            await this.prisma.serviceNavLink.delete({ where: { id: link.id } });
          } else {
            await this.prisma.serviceNavLink.update({
              where: { id: link.id },
              data: { groupId: target.id },
            });
          }
        }
        await this.prisma.serviceNavGroup.delete({ where: { id: legacy.id } });
      }
    } catch {
      /* ignore merge failures on first boot */
    }
  }

  /** 把首页实践营入口迁到「夏校冬校」分类 */
  private async ensureCampSeed() {
    let group = await this.prisma.serviceNavGroup.findFirst({ where: { name: UNIFIED_GROUP } });
    if (!group) {
      group = await this.prisma.serviceNavGroup.create({
        data: { name: UNIFIED_GROUP, sort: 0, enabled: true },
      });
    }
    const exists = await this.prisma.serviceNavLink.findFirst({
      where: { groupId: group.id, title: CAMP_TITLE },
    });
    /** 小程序 / H5 本地封面；后台也可再换成上传图 */
    const defaultCover = '/images/camp-cover.jpg';
    if (exists) {
      if (!String(exists.cover || '').trim()) {
        await this.prisma.serviceNavLink.update({
          where: { id: exists.id },
          data: { cover: defaultCover },
        });
      }
      return;
    }
    await this.prisma.serviceNavLink.create({
      data: {
        groupId: group.id,
        title: CAMP_TITLE,
        type: 'link',
        url: CAMP_URL,
        subtitle: CAMP_SUB,
        cover: defaultCover,
        sort: 0,
        enabled: true,
      },
    });
  }

  private listSelect() {
    return {
      id: true,
      groupId: true,
      title: true,
      type: true,
      url: true,
      subtitle: true,
      cover: true,
      sort: true,
      enabled: true,
      createdAt: true,
      updatedAt: true,
    };
  }

  /** 小程序 / H5 公开读取：仅启用的分组与条目 */
  async publicNav() {
    const groups = await this.prisma.serviceNavGroup.findMany({
      where: { enabled: true },
      orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      include: {
        links: {
          where: { enabled: true },
          orderBy: [{ sort: 'asc' }, { id: 'asc' }],
          select: this.listSelect(),
        },
      },
    });
    return {
      groups: groups.map((g) => ({
        id: g.id,
        name: g.name,
        links: g.links.map((item) => this.publicCard(item)),
      })),
    };
  }

  private publicCard(item: {
    id: number;
    groupId: number;
    title: string;
    type: string;
    url: string;
    subtitle: string;
    cover: string;
    sort: number;
    enabled?: boolean;
    createdAt?: Date;
  }) {
    const type = item.type === 'article' ? 'article' : 'link';
    return {
      id: item.id,
      groupId: item.groupId,
      title: item.title,
      type,
      url: type === 'link' ? item.url : '',
      subtitle: item.subtitle || '',
      cover: item.cover || '',
      sort: item.sort,
      createdAt: item.createdAt,
    };
  }

  async publicItem(id: number) {
    const row = await this.prisma.serviceNavLink.findFirst({
      where: { id, enabled: true, group: { enabled: true } },
      include: { group: { select: { id: true, name: true } } },
    });
    if (!row) throw new NotFoundException('内容不存在');
    const type = row.type === 'article' ? 'article' : 'link';
    return {
      id: row.id,
      groupId: row.groupId,
      groupName: row.group?.name || '',
      title: row.title,
      type,
      url: type === 'link' ? row.url : '',
      subtitle: row.subtitle || '',
      cover: row.cover || '',
      content: type === 'article' ? row.content || '' : '',
      contentHtml: type === 'article' ? renderMarkdown(row.content || '') : '',
      createdAt: row.createdAt,
    };
  }

  async adminList() {
    const groups = await this.prisma.serviceNavGroup.findMany({
      orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      include: {
        links: { orderBy: [{ sort: 'asc' }, { id: 'asc' }] },
      },
    });
    return { groups };
  }

  async saveGroup(body: { id?: number; name?: string; sort?: number; enabled?: boolean }) {
    const name = String(body.name || '').trim();
    if (!name) throw new BadRequestException('请填写分组名称');
    const sort = Number.isFinite(Number(body.sort)) ? Number(body.sort) : 0;
    const enabled = body.enabled !== false;
    if (body.id) {
      const row = await this.prisma.serviceNavGroup.findUnique({ where: { id: Number(body.id) } });
      if (!row) throw new NotFoundException('分组不存在');
      return this.prisma.serviceNavGroup.update({
        where: { id: row.id },
        data: { name, sort, enabled },
      });
    }
    return this.prisma.serviceNavGroup.create({ data: { name, sort, enabled } });
  }

  async removeGroup(id: number) {
    const row = await this.prisma.serviceNavGroup.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('分组不存在');
    await this.prisma.serviceNavGroup.delete({ where: { id } });
    return { ok: true };
  }

  async saveLink(body: {
    id?: number;
    groupId?: number;
    title?: string;
    type?: string;
    url?: string;
    content?: string;
    cover?: string;
    subtitle?: string;
    sort?: number;
    enabled?: boolean;
  }) {
    const title = String(body.title || '').trim();
    if (!title) throw new BadRequestException('请填写标题');
    const type = body.type === 'article' ? 'article' : 'link';
    const url = String(body.url || '').trim();
    const content = String(body.content || '');
    const cover = String(body.cover || '').trim();
    const subtitle = String(body.subtitle || '').trim();
    if (type === 'link') {
      if (!url) throw new BadRequestException('请填写链接地址');
      if (!/^https?:\/\//i.test(url) && !url.startsWith('/')) {
        throw new BadRequestException('链接需以 http(s):// 开头，或填写站内路径如 /m/camp');
      }
    } else if (!content.trim()) {
      throw new BadRequestException('请填写文章内容');
    }
    const groupId = Number(body.groupId);
    if (!groupId) throw new BadRequestException('请选择所属分组');
    const group = await this.prisma.serviceNavGroup.findUnique({ where: { id: groupId } });
    if (!group) throw new NotFoundException('分组不存在');
    const sort = Number.isFinite(Number(body.sort)) ? Number(body.sort) : 0;
    const enabled = body.enabled !== false;
    const data = {
      groupId,
      title,
      type,
      url: type === 'link' ? url : '',
      content: type === 'article' ? content : '',
      cover,
      subtitle,
      sort,
      enabled,
    };
    if (body.id) {
      const row = await this.prisma.serviceNavLink.findUnique({ where: { id: Number(body.id) } });
      if (!row) throw new NotFoundException('条目不存在');
      return this.prisma.serviceNavLink.update({ where: { id: row.id }, data });
    }
    return this.prisma.serviceNavLink.create({ data });
  }

  async removeLink(id: number) {
    const row = await this.prisma.serviceNavLink.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('条目不存在');
    await this.prisma.serviceNavLink.delete({ where: { id } });
    return { ok: true };
  }

  async saveImage(file?: { buffer?: Buffer; mimetype?: string; originalname?: string }) {
    const buffer = file?.buffer;
    if (!buffer?.length) throw new BadRequestException('请上传图片');
    if (buffer.length > 5 * 1024 * 1024) throw new BadRequestException('图片不能超过 5MB');
    const mime = String(file?.mimetype || '');
    let ext = '.png';
    if (mime.includes('jpeg') || mime.includes('jpg')) ext = '.jpg';
    else if (mime.includes('webp')) ext = '.webp';
    else if (mime.includes('gif')) ext = '.gif';
    else if (mime.includes('png')) ext = '.png';
    else if (!/^image\//.test(mime)) throw new BadRequestException('仅支持图片');
    const name = `${randomUUID()}${ext}`;
    const dir = join(process.cwd(), 'uploads', 'services');
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, name), buffer);
    return { url: `/uploads/services/${name}` };
  }
}
