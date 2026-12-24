import { ModuleRef } from '@nestjs/core';
import { AdminService } from '../admin/admin.service';
import { PrismaService } from '@/common/prisma/prisma.service';
import { ForbiddenException, Header, ServiceUnavailableException, BadRequestException, Body, Controller, Delete, Get, Param, Post, Put, Query, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { AdminPermissionGuard } from '@/common/guards/admin-permission.guard';
import { Perm, hasPermission } from '@/modules/admin/admin.permissions';
import { FinanceService } from './finance.service';
import { BankTxnService } from './bank.service';
import { AdvanceService } from './advance.service';
import { InvoiceService } from './invoice.service';
import { PrivateAccountService } from './private-account.service';
import { ReserveService } from './reserve.service';

@Controller('admin/finance')
@UseGuards(JwtAuthGuard, AdminPermissionGuard)
export class FinanceAdminController {
  constructor(
    private modules: ModuleRef,
    private prisma: PrismaService,
    private finance: FinanceService,
    private bank: BankTxnService,
    private advances: AdvanceService,
    private invoices: InvoiceService,
    private privateAccounts: PrivateAccountService,
    private reserves: ReserveService,
  ) {}

  @Perm('finance.collections', 'finance.merchantRefund')
  @Post('collections')
  @Header('Cache-Control', 'no-store')
  async collections(@Body() body: any, @Req() req: any) {
    const superAdmin = !!req.admin.isSuper;
    const merchant = !superAdmin && !hasPermission(req.admin, 'finance.collections') && hasPermission(req.admin, 'finance.merchantRefund');
    if (merchant && !['list', 'refund'].includes(body?.action)) throw new ForbiddenException('商户只可查看本商户订单和退款');
    if (body?.action === 'refund' && !merchant && !superAdmin) throw new ForbiddenException('没有退款权限');
    if (body?.action === 'bindOwner' && !superAdmin) throw new ForbiddenException('仅超级管理员可绑定账号');
    // A cached finance session alone cannot authorize a platform refund.
    const { pin, ...payload } = body || {};
    const refundVerified = superAdmin && payload.action === 'refund';
    if (refundVerified) {
      if (typeof pin !== 'string' || !/^[0-9]{6}$/.test(pin)) throw new BadRequestException('请输入六位财务密码');
      await this.modules.get(AdminService, { strict: false }).verifyFinancePin(req.admin.id, pin);
    }
    const operators = superAdmin ? (await this.prisma.adminAccount.findMany({
      where: { status: 1, role: 'admin', isSuper: false },
      select: { id: true, username: true, name: true, permissions: true, status: true },
    })).filter(a => hasPermission(a, 'finance.merchantRefund') && !hasPermission(a,'finance.collections'))
      .map(({id, name, username}) => ({id, name, username})) : [];
    if (body?.action === 'bindOwner' && body.owner !== null && !operators.some(a=>a.id===body.owner))
      throw new BadRequestException('请先为独立商户账号分配商户退款权限');
    if (!superAdmin && ['add', 'rotate', 'wechat', 'xpay', 'merchantV2'].includes(body?.action)) throw new ForbiddenException('仅超级管理员可管理支付凭据');
    const token = process.env.PAY_CENTER_TOKEN;
    if (!token) throw new ServiceUnavailableException('支付中心尚未配置，请联系管理员');
    try {
      const result = await fetch('http://127.0.0.1:3218/internal/manage', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(6000),
        headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
        body: JSON.stringify({ ...payload, actor: req.admin.id, superAdmin, merchant, refundVerified }),
      });
      if (result.status === 403) throw new ForbiddenException('此账号未绑定该商户，请联系超级管理员');
      if (result.status === 400 && body.action === 'refund') throw new BadRequestException('金额必须大于零且不能超过剩余可退金额');
      if (result.status === 409 && body.action === 'refund') throw new BadRequestException('订单金额或退款状态已变化，请刷新后核对');
      if (result.status === 409 && body.action === 'bindOwner') throw new BadRequestException('账号已绑定其他商户或记录已变化，请刷新核对');
      if (result.status === 400 && body.action === 'xpay') throw new BadRequestException('请核对虚拟支付凭据、套餐编号、道具 ID 和价格，启用时需完整配置');
      if (result.status === 422 && body.action === 'merchantV2') throw new BadRequestException(body.enabled ? '请先配置 API v2 密钥和出口 IPv4' : '虚拟支付尚未启用，请先暂停星球云收款再关闭 V2');
      if (result.status === 422 && body.app === 'xingqiuyun') throw new BadRequestException('请先启用星球云虚拟支付');
      if (result.status === 422) throw new BadRequestException('请先配置微信收款账户');
      if (result.status === 409 && body.action === 'wechat') throw new BadRequestException('配置已变化，请刷新后重试');
      if (result.status === 400 && body.action === 'wechat') throw new BadRequestException('请核对微信商户号、证书、公钥 ID、出口 IPv4 和各版本独立密钥格式');
      if (result.status === 400 && body.action === 'add') throw new BadRequestException('请核对商户编号和公网 HTTPS 通知地址，星球云请使用 Duixiao 支付方式的回调地址');
      if (result.status === 409) throw new BadRequestException('记录已有变化，请刷新后再操作');
      if (result.status === 400) throw new BadRequestException('请检查商品编号、业务类型、名称和金额');
      if (result.ok) return { ...await result.json(), operators };
    } catch (e) {
      if (e instanceof BadRequestException || e instanceof ForbiddenException) throw e;
    }
    throw new ServiceUnavailableException('支付中心暂不可用，请刷新核对操作结果');
  }

  @Perm('finance.overview')
  @Get('overview')
  overview(@Query('month') month?: string, @Query('organizationId') organizationId?: string) {
    return this.finance.overview(month, {
      organizationId: organizationId ? Number(organizationId) : null,
    });
  }

  @Perm('finance.overview')
  @Get('school-value')
  schoolValue() {
    return this.finance.schoolValues();
  }

  @Perm('finance.overview')
  @Get('monthly')
  monthly(
    @Query('year') year?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('group') group?: string,
    @Query('organizationId') organizationId?: string,
  ) {
    return this.finance.monthlyTable({
      year: year ? Number(year) : undefined,
      from,
      to,
      group,
      scope: { organizationId: organizationId ? Number(organizationId) : null },
    });
  }

  @Perm('finance.overview')
  @Get('months/:month/courses')
  monthCourses(@Param('month') month: string, @Query('organizationId') organizationId?: string) {
    return this.finance.monthCourses(month, {
      organizationId: organizationId ? Number(organizationId) : null,
    });
  }

  @Perm('finance.teacher')
  @Get('teachers')
  teachers(@Query('month') month?: string, @Query('organizationId') organizationId?: string) {
    return this.finance.teacherStats(month, {
      organizationId: organizationId ? Number(organizationId) : null,
    });
  }

  @Perm('finance.teacher')
  @Get('teachers/:id')
  teacherDetail(
    @Param('id') id: string,
    @Query('month') month?: string,
    @Query('organizationId') organizationId?: string,
  ) {
    return this.finance.teacherDetail(Number(id), month, {
      organizationId: organizationId ? Number(organizationId) : null,
    });
  }

  @Perm('finance.org')
  @Get('orgs')
  orgs(@Query('month') month?: string) {
    return this.finance.orgStats(month);
  }

  @Perm('finance.org')
  @Get('org-profit')
  orgProfit(
    @Query('month') month?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('organizationId') organizationId?: string,
  ) {
    return this.finance.orgProfitDetail({
      month,
      from,
      to,
      organizationId: organizationId ? Number(organizationId) : null,
    });
  }

  @Perm('finance.statement')
  @Get('statement')
  statement(@Query('month') month: string) {
    return this.finance.monthlyStatement(month);
  }

  @Perm('finance.statement')
  @Post('statement/:month/lock')
  lockMonth(@Param('month') month: string, @Body() body: { note?: string }, @Req() req: any) {
    return this.finance.lockMonth(month, Number(req.user?.adminId) || undefined, body?.note, {
      adminId: Number(req.user?.adminId) || null,
      adminName: String(req.admin?.name || req.admin?.username || req.user?.username || '').trim(),
      req,
    });
  }

  @Perm('finance.statement')
  @Post('statement/:month/unlock')
  unlockMonth(@Param('month') month: string, @Req() req: any) {
    return this.finance.unlockMonth(month, {
      adminId: Number(req.user?.adminId) || null,
      adminName: String(req.admin?.name || req.admin?.username || req.user?.username || '').trim(),
      req,
    });
  }

  @Perm('finance.split')
  @Get('split')
  split(@Query('month') month?: string) {
    return this.finance.splitOverview(month);
  }

  @Perm('finance.split')
  @Put('split/config')
  saveSplitConfig(@Body() body: any) {
    return this.finance.saveSplitConfig(body);
  }

  @Perm('finance.split')
  @Post('split/collections')
  createSplit(@Body() body: any) {
    return this.finance.createSplitCollection(body);
  }

  @Perm('finance.split')
  @Put('split/collections/:id')
  updateSplit(@Param('id') id: string, @Body() body: any) {
    return this.finance.updateSplitCollection(Number(id), body);
  }

  @Perm('finance.split')
  @Delete('split/collections/:id')
  deleteSplit(@Param('id') id: string) {
    return this.finance.deleteSplitCollection(Number(id));
  }

  @Perm('finance.split', 'finance.sheet', 'finance.payout')
  @Get('split/sheet')
  splitSheet(@Query('month') month?: string) {
    return this.finance.splitSheet(month);
  }

  @Perm('finance.payout')
  @Get('payouts')
  payouts(@Query('month') month?: string) {
    return this.finance.splitPayouts(month);
  }

  @Perm('finance.payout')
  @Post('payouts/:month/mark')
  markPayouts(@Param('month') month: string, @Body() body: any, @Req() req: any) {
    return this.finance.markSplitPayouts(month, body, Number(req.user?.adminId) || undefined, {
      adminId: Number(req.user?.adminId || req.admin?.id) || null,
      adminName: String(req.admin?.name || req.admin?.username || req.user?.username || '').trim(),
      req,
    });
  }

  @Perm('finance.org')
  @Get('orgs/:id')
  orgDetail(@Param('id') id: string, @Query('month') month?: string) {
    return this.finance.orgDetail(Number(id), month);
  }

  @Perm('finance.rule')
  @Get('rules')
  rules() {
    return this.finance.listRules();
  }

  @Perm('finance.rule')
  @Put('rules/:courseId')
  saveRule(@Param('courseId') courseId: string, @Body() body: any) {
    return this.finance.saveCourseRule(Number(courseId), body);
  }

  @Perm('finance.overview')
  @Get('sync-courses')
  syncCourses() {
    return this.finance.listSyncCourses();
  }

  @Perm('finance.overview')
  @Post('sync')
  sync(@Body() body: { courseIds?: number[] }) {
    return this.finance.syncAllSessions({ courseIds: body?.courseIds || [] });
  }

  @Perm('finance.overview')
  @Post('settle/:month')
  settle(@Param('month') month: string, @Body() body: { note?: string }, @Req() req: any) {
    return this.finance.settleMonth(month, Number(req.user?.adminId) || undefined, body?.note);
  }

  @Perm('finance.overview')
  @Post('reopen/:month')
  reopen(@Param('month') month: string) {
    return this.finance.reopenMonth(month);
  }

  @Perm('trade.order')
  @Post('orders/:id/paid')
  markPaid(@Param('id') id: string, @Body() body: { payAmount?: number }) {
    return this.finance.markOrderPaid(Number(id), body?.payAmount);
  }

  @Perm('trade.order')
  @Post('orders/:id/refund')
  refund(@Param('id') id: string, @Body() body: { refundAmount?: number }) {
    return this.finance.markOrderRefunded(Number(id), body?.refundAmount);
  }

  @Perm('finance.bank')
  @Get('bank-txns')
  bankTxns() {
    return this.bank.list();
  }

  @Perm('finance.bank')
  @Post('bank-txns/import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 8 * 1024 * 1024 } }))
  importBankTxns(@UploadedFile() file?: { buffer?: Buffer }) {
    if (!file?.buffer?.length) throw new BadRequestException('请上传交易查询文件');
    return this.bank.importWorkbook(file.buffer);
  }

  @Perm('finance.bank')
  @Post('bank-txns/:id/allocs')
  allocateBankTxn(
    @Param('id') id: string,
    @Body() body: { userId?: number | null; name?: string; amount?: number; note?: string; accountId?: number },
    @Req() req: any,
  ) {
    return this.bank.allocate(Number(id), body, {
      adminId: Number(req.user?.adminId || req.admin?.id) || null,
      adminName: String(req.admin?.name || req.admin?.username || req.user?.username || '').trim(),
      req,
    });
  }

  @Perm('finance.bank')
  @Put('bank-txns/allocs/:id/lock')
  lockBankAlloc(@Param('id') id: string, @Body() body: { locked?: boolean }, @Req() req: any) {
    return this.bank.setLock(Number(id), body?.locked !== false, {
      adminId: Number(req.user?.adminId || req.admin?.id) || null,
      adminName: String(req.admin?.name || req.admin?.username || req.user?.username || '').trim(),
      req,
    });
  }

  @Perm('finance.bank')
  @Delete('bank-txns/allocs/:id')
  removeBankAlloc(@Param('id') id: string) {
    return this.bank.removeAlloc(Number(id));
  }

  @Perm('finance.bank', 'finance.payout')
  @Get('private-accounts')
  listPrivateAccounts() {
    return this.privateAccounts.list();
  }

  @Perm('finance.bank', 'finance.payout')
  @Get('private-accounts/:id')
  privateAccountDetail(@Param('id') id: string) {
    return this.privateAccounts.getAccountDetail(Number(id));
  }

  @Perm('finance.bank')
  @Post('private-accounts/deposit')
  async depositPrivate(@Body() body: any, @Req() req: any) {
    const available = await this.bank.availableBalanceCents();
    return this.privateAccounts.depositFromAvailable(body, available, {
      adminId: Number(req.user?.adminId || req.admin?.id) || null,
      adminName: String(req.admin?.name || req.admin?.username || req.user?.username || '').trim(),
      req,
    });
  }

  @Perm('finance.bank')
  @Post('private-accounts/withdraw')
  withdrawPrivate(@Body() body: any, @Req() req: any) {
    return this.privateAccounts.withdrawToAvailable(body, {
      adminId: Number(req.user?.adminId || req.admin?.id) || null,
      adminName: String(req.admin?.name || req.admin?.username || req.user?.username || '').trim(),
      req,
    });
  }

  @Perm('finance.bank')
  @Post('private-accounts/adjust')
  async adjustPrivate(@Body() body: any, @Req() req: any) {
    const available = await this.bank.availableBalanceCents();
    return this.privateAccounts.adjust(body, available, {
      adminId: Number(req.user?.adminId || req.admin?.id) || null,
      adminName: String(req.admin?.name || req.admin?.username || req.user?.username || '').trim(),
      req,
    });
  }

  @Perm('finance.payout')
  @Get('advances')
  listAdvances() {
    return this.advances.list();
  }

  @Perm('finance.payout')
  @Post('advances')
  createAdvance(@Body() body: any, @Req() req: any) {
    return this.advances.create(body, Number(req.user?.adminId) || undefined);
  }

  @Perm('finance.payout')
  @Post('advances/:id/close')
  closeAdvance(@Param('id') id: string) {
    return this.advances.close(Number(id));
  }

  @Perm('finance.payout', 'finance.bank')
  @Post('advances/:id/repay')
  repayAdvance(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.advances.repayFromTxn(Number(id), body, Number(req.user?.adminId) || undefined);
  }

  @Perm('finance.payout', 'finance.bank')
  @Post('advance-repays/:id/confirm')
  confirmAdvanceRepay(@Param('id') id: string, @Req() req: any) {
    return this.advances.confirmRepay(Number(id), Number(req.user?.adminId) || undefined);
  }

  @Perm('finance.payout', 'finance.bank')
  @Delete('advance-repays/:id')
  rejectAdvanceRepay(@Param('id') id: string) {
    return this.advances.rejectRepay(Number(id));
  }

  @Perm('finance.split')
  @Get('invoices')
  listInvoices(@Query('month') month?: string) {
    return this.invoices.list(month);
  }

  @Perm('finance.split')
  @Post('invoices')
  createInvoice(@Body() body: any, @Req() req: any) {
    return this.invoices.create(body, Number(req.user?.adminId) || undefined, this.audit(req));
  }

  @Perm('finance.split')
  @Put('invoices/:id')
  updateInvoice(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.invoices.update(Number(id), body, this.audit(req));
  }

  @Perm('finance.split')
  @Delete('invoices/:id')
  removeInvoice(@Param('id') id: string, @Req() req: any) {
    return this.invoices.remove(Number(id), this.audit(req));
  }

  @Perm('finance.split')
  @Post('invoices/import-pdf')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 12 * 1024 * 1024 } }))
  importInvoicePdf(
    @UploadedFile() file: { buffer?: Buffer; originalname?: string; mimetype?: string },
    @Body() body: any,
    @Req() req: any,
  ) {
    return this.invoices.importPdf(file, body, Number(req.user?.adminId) || undefined);
  }

  @Perm('finance.bank')
  @Get('reserves')
  listReserves() {
    return this.reserves.list();
  }

  @Perm('finance.bank')
  @Post('reserves/sync/:month')
  syncReserves(@Param('month') month: string, @Req() req: any) {
    return this.finance.syncMonthReserves(month, this.audit(req));
  }

  @Perm('finance.bank')
  @Post('reserves/manual')
  async manualReserve(@Body() body: any, @Req() req: any) {
    const available = await this.bank.availableBalanceCents();
    return this.reserves.manualAdjust(body, available, this.audit(req));
  }

  @Perm('finance.bank')
  @Post('expenses')
  async createExpense(@Body() body: any, @Req() req: any) {
    const available = body?.afterImport === true ? null : await this.bank.availableBalanceCents();
    return this.reserves.createExpense(body, available, this.audit(req));
  }

  @Perm('finance.bank')
  @Post('expenses/:id/match')
  matchExpense(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.reserves.matchExpense(Number(id), body, this.audit(req));
  }

  @Perm('finance.bank')
  @Post('expenses/:id/void')
  voidExpense(@Param('id') id: string, @Req() req: any) {
    return this.reserves.voidExpense(Number(id), this.audit(req));
  }

  private audit(req: any) {
    return {
      adminId: Number(req.user?.adminId || req.admin?.id) || null,
      adminName: String(req.admin?.name || req.admin?.username || req.user?.username || '').trim(),
      req,
    };
  }
}
