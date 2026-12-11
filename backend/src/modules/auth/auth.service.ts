import { BadRequestException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '@/common/prisma/prisma.service';
import {
  AGREEMENT_BODY_KEY,
  AGREEMENT_TITLE_KEY,
  DEFAULT_AGREEMENT,
} from '@/common/agreement';
import { clientIp, rateLimit } from '@/common/security';
import { SmsService } from '../sms/sms.service';
import { UserService } from '../user/user.service';
import { WxLoginDto } from './dto/wx-login.dto';

@Injectable()
export class AuthService {
  constructor(
    private userService: UserService,
    private jwtService: JwtService,
    private prisma: PrismaService,
    private smsService: SmsService,
  ) {}

  async getAgreement() {
    const rows = await this.prisma.appSetting.findMany({
      where: { key: { in: [AGREEMENT_TITLE_KEY, AGREEMENT_BODY_KEY] } },
    });
    const map = Object.fromEntries(rows.map((row) => [row.key, row.value]));
    return {
      title: map[AGREEMENT_TITLE_KEY]?.trim() || DEFAULT_AGREEMENT.title,
      content: map[AGREEMENT_BODY_KEY]?.trim() || DEFAULT_AGREEMENT.content,
    };
  }

  smsStatus() {
    return this.smsService.getStatus();
  }

  sendSmsCode(phone: string, req?: any) {
    return this.smsService.sendLoginCode(phone, req);
  }

  async wxLogin(wxLoginDto: WxLoginDto) {
    const nickname = wxLoginDto.nickname?.trim();
    const avatar = wxLoginDto.avatar?.trim();
    const openid = await this.getWxOpenid(wxLoginDto.code);

    let user = await this.userService.findByOpenid(openid);
    if (!user) {
      try {
        user = await this.userService.create(openid, { nickname, avatar });
      } catch (err: any) {
        // 并发首次登录可能撞 openid 唯一约束，改为取已有账号
        if (err?.code === 'P2002') {
          user = await this.userService.findByOpenid(openid);
        }
        if (!user) throw err;
      }
    } else {
      user = await this.userService.applyLogin(user.id, { nickname, avatar });
    }

    return this.issueSession(user);
  }

  async smsLogin(
    dto: { phone: string; code: string; nickname?: string; avatar?: string },
    req?: { ip?: string; headers?: Record<string, any>; socket?: { remoteAddress?: string } },
  ) {
    if (process.env.MOBILE_LOGIN === '0' || process.env.MOBILE_LOGIN === 'false') {
      throw new UnauthorizedException('手机网页登录已关闭');
    }
    rateLimit(`sms-login:${clientIp(req)}`, 40, 15 * 60 * 1000);
    const phone = this.smsService.consumeLoginCode(dto.phone, dto.code);
    const nickname = dto.nickname?.trim();
    const avatar = dto.avatar?.trim();

    let user = await this.userService.findByPhone(phone);
    if (!user) {
      rateLimit(`sms-register:${clientIp(req)}`, 20, 60 * 60 * 1000);
      user = await this.userService.create(`phone:${phone}`, { nickname, avatar, phone });
    } else {
      user = await this.userService.applyLogin(user.id, { nickname, avatar, phone });
    }

    return this.issueSession(user);
  }

  /** 更换手机号发码：与已绑定号码相同则不发送；间隔仍为 60 秒 */
  async sendBindPhoneCode(
    userId: number,
    phone: string,
    req?: { ip?: string; headers?: Record<string, any>; socket?: { remoteAddress?: string } },
  ) {
    const current = await this.userService.findById(userId);
    if (current.phone && current.phone === phone) {
      throw new BadRequestException('与当前绑定手机号相同，无需获取验证码');
    }
    return this.smsService.sendLoginCode(phone, req);
  }

  /** 已登录用户绑定或更换手机号；微信侧若新号已有 H5 账号则合并并保留认证 */
  async bindPhone(
    userId: number,
    dto: { phone: string; code: string },
    req?: { ip?: string; headers?: Record<string, any>; socket?: { remoteAddress?: string } },
  ) {
    const current = await this.userService.findById(userId);
    if (current.phone && current.phone === dto.phone) {
      throw new BadRequestException('与当前绑定手机号相同');
    }
    rateLimit(`sms-bind:${clientIp(req)}`, 40, 15 * 60 * 1000);
    const phone = this.smsService.consumeLoginCode(dto.phone, dto.code);
    const user = await this.userService.bindPhoneAndMerge(userId, phone);
    return this.issueSession(user);
  }

  /** 设备号登录已停用 */
  async mobileLogin() {
    throw new BadRequestException('请使用手机号验证码登录');
  }

  /**
   * 小程序只在 envVersion=develop 时带上密钥。
   * 服务器要有 DEV_IMPERSONATE_KEY，或同目录的 dev-impersonate.key。
   * 对不上就当作接口不存在。
   */
  private devImpersonateKey() {
    const fromEnv = String(process.env.DEV_IMPERSONATE_KEY || '').trim();
    if (fromEnv) return fromEnv;
    const files = [
      join(process.cwd(), 'dev-impersonate.key'),
      join(process.cwd(), 'dist', 'dev-impersonate.key'),
    ];
    for (const file of files) {
      if (!existsSync(file)) continue;
      try {
        const text = readFileSync(file, 'utf8').trim();
        if (text) return text;
      } catch {
        /* 继续找下一处 */
      }
    }
    return '';
  }

  private assertDevImpersonate(key?: string) {
    const expect = this.devImpersonateKey();
    const enabled = process.env.DEV_IMPERSONATE === '1' || !!expect;
    if (!enabled || !expect || String(key || '').trim() !== expect) {
      throw new NotFoundException('接口不存在');
    }
  }

  async devTeachers(key: string, keyword?: string) {
    this.assertDevImpersonate(key);
    const kw = String(keyword || '').trim();
    const where: any = {
      OR: [{ role: 'teacher' }, { teacherCert: { isNot: null } }],
    };
    if (kw) {
      where.AND = [{
        OR: [
          { nickname: { contains: kw } },
          { phone: { contains: kw } },
          { teacherCert: { is: { realName: { contains: kw } } } },
          { teacherCert: { is: { teacherNo: { contains: kw } } } },
        ],
      }];
    }
    const rows = await this.prisma.user.findMany({
      where,
      take: 40,
      orderBy: { id: 'desc' },
      select: {
        id: true,
        nickname: true,
        phone: true,
        avatar: true,
        role: true,
        status: true,
        teacherCert: { select: { realName: true, teacherNo: true, status: true } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.teacherCert?.realName || row.nickname || `用户${row.id}`,
      nickname: row.nickname || '',
      phone: row.phone || '',
      teacherNo: row.teacherCert?.teacherNo || '',
      certStatus: row.teacherCert?.status || '',
      role: row.role,
      status: row.status,
    }));
  }

  async devSwitch(key: string, userId: number) {
    this.assertDevImpersonate(key);
    const id = Number(userId);
    if (!Number.isFinite(id) || id <= 0) throw new BadRequestException('请选择老师');
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('账号不存在');
    return this.issueSession(user);
  }

  private issueSession(user: {
    id: number;
    openid: string;
    role: string;
    nickname?: string | null;
    avatar?: string | null;
    phone?: string | null;
    status: number;
  }) {
    return this.generateToken(user.id, user.openid, user.role).then((token) => ({
      token,
      user: {
        id: user.id,
        nickname: user.nickname,
        avatar: user.avatar,
        phone: user.phone,
        role: user.role,
        status: user.status,
      },
      expiresIn: process.env.JWT_EXPIRES_IN || '30d',
    }));
  }

  private async getWxOpenid(code: string): Promise<string> {
    const rows = await this.prisma.appSetting.findMany({
      where: { key: { in: ['wxAppId', 'wxAppSecret'] } },
    });
    const map = Object.fromEntries(rows.map((row) => [row.key, row.value]));
    const appid = this.pickWxValue(map.wxAppId, process.env.WX_APPID);
    const secret = this.pickWxValue(map.wxAppSecret, process.env.WX_SECRET);
    if (!appid || !secret) {
      if (process.env.ALLOW_DEV_WX === '1' && process.env.NODE_ENV !== 'production') {
        return 'dev-teacher';
      }
      throw new UnauthorizedException('微信登录未配置，请在后台「系统设置 → 小程序」填写 AppID 和 AppSecret');
    }
    const url = `https://api.weixin.qq.com/sns/jscode2session?appid=${encodeURIComponent(appid)}&secret=${encodeURIComponent(secret)}&js_code=${encodeURIComponent(code)}&grant_type=authorization_code`;
    let data: { openid?: string; errmsg?: string; errcode?: number };
    try {
      const response = await fetch(url);
      data = await response.json();
    } catch (err: any) {
      throw new UnauthorizedException(`微信登录暂时不可用：${err?.message || '网络异常'}`);
    }
    if (!data?.openid) throw new UnauthorizedException(data?.errmsg || '微信登录失败');
    return data.openid;
  }

  private pickWxValue(stored?: string | null, envValue?: string) {
    const fromDb = String(stored || '').trim();
    if (fromDb && !fromDb.includes('your-')) return fromDb;
    const fromEnv = String(envValue || '').trim();
    if (fromEnv && !fromEnv.includes('your-')) return fromEnv;
    return '';
  }

  private async generateToken(userId: number, openid: string, role: string): Promise<string> {
    const secret = process.env.JWT_SECRET;
    if (!secret) throw new UnauthorizedException('登录服务未就绪，请稍后重试');
    return this.jwtService.signAsync(
      { userId, openid, role },
      { secret, expiresIn: (process.env.JWT_EXPIRES_IN || '30d') as any },
    );
  }
}
