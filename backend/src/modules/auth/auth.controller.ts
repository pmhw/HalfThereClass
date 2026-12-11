import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOperation } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { WxLoginDto } from './dto/wx-login.dto';
import { MobileLoginDto } from './dto/mobile-login.dto';
import { BindPhoneDto, SendSmsDto, SmsLoginDto } from './dto/sms-login.dto';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { CurrentUser } from '@/common/decorators/current-user.decorator';

@ApiTags('认证')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Get('agreement')
  @ApiOperation({ summary: '用户协议' })
  agreement() {
    return this.authService.getAgreement();
  }

  @Get('sms/status')
  @ApiOperation({ summary: '短信登录是否可用' })
  smsStatus() {
    return this.authService.smsStatus();
  }

  @Post('sms/send')
  @ApiOperation({ summary: '发送登录/绑定验证码' })
  sendSms(@Body() dto: SendSmsDto, @Req() req: any) {
    return this.authService.sendSmsCode(dto.phone, req);
  }

  @Post('sms/login')
  @ApiOperation({ summary: '手机号验证码登录/注册' })
  smsLogin(@Body() dto: SmsLoginDto, @Req() req: any) {
    return this.authService.smsLogin(dto, req);
  }

  @Post('bind-phone/code')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '绑定/更换手机号时发送验证码（与当前号码相同则拒绝）' })
  sendBindPhoneCode(
    @CurrentUser('userId') userId: number,
    @Body() dto: SendSmsDto,
    @Req() req: any,
  ) {
    return this.authService.sendBindPhoneCode(userId, dto.phone, req);
  }

  @Post('bind-phone')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '绑定或更换手机号（短信验证；微信侧已有 H5 账号则合并）' })
  bindPhone(
    @CurrentUser('userId') userId: number,
    @Body() dto: BindPhoneDto,
    @Req() req: any,
  ) {
    return this.authService.bindPhone(userId, dto, req);
  }

  @Post('wx-login')
  @ApiOperation({ summary: '微信登录' })
  wxLogin(@Body() wxLoginDto: WxLoginDto) {
    return this.authService.wxLogin(wxLoginDto);
  }

  @Post('mobile-login')
  @ApiOperation({ summary: '已停用：请改用短信登录' })
  mobileLogin(@Body() _dto: MobileLoginDto) {
    return this.authService.mobileLogin();
  }

  @Post('dev/teachers')
  @ApiOperation({ summary: '开发版：搜索可切换的老师（需 DEV_IMPERSONATE）' })
  devTeachers(@Body() body: { key?: string; keyword?: string }) {
    return this.authService.devTeachers(body?.key || '', body?.keyword);
  }

  @Post('dev/switch')
  @ApiOperation({ summary: '开发版：切换为指定老师登录（需 DEV_IMPERSONATE）' })
  devSwitch(@Body() body: { key?: string; userId?: number }) {
    return this.authService.devSwitch(body?.key || '', Number(body?.userId));
  }
}
