import { Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { AdminPermissionGuard } from '@/common/guards/admin-permission.guard';
import { Perm } from '@/modules/admin/admin.permissions';
import { EventsService } from './events.service';

@ApiTags('赛事')
@Controller('events')
export class EventsPublicController {
  constructor(private readonly service: EventsService) {}

  @Get('moments')
  @ApiOperation({ summary: '赛事时刻（公开）' })
  moments(
    @Query('month') month?: string,
    @Query('grade') grade?: string,
    @Query('limit') limit?: string,
    @Query('upcoming') upcoming?: string,
  ) {
    return this.service.publicMoments({ month, grade, limit, upcoming });
  }

  @Get('contests')
  @ApiOperation({ summary: '赛事合集列表（公开）' })
  contests(@Query('category') category?: string) {
    return this.service.publicContests({ category });
  }

  @Get('contests/:slug')
  @ApiOperation({ summary: '竞赛详情（公开）' })
  contestDetail(@Param('slug') slug: string) {
    return this.service.publicContestDetail(slug);
  }
}

@ApiTags('管理后台')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, AdminPermissionGuard)
@Controller('admin/events')
export class EventsAdminController {
  constructor(private readonly service: EventsService) {}

  @Perm('admin.settings')
  @Get('moments')
  @ApiOperation({ summary: '赛事时刻列表' })
  list() {
    return this.service.adminList();
  }

  @Perm('admin.settings')
  @Post('moments')
  @ApiOperation({ summary: '新建赛事时刻' })
  create(@Body() body: any) {
    return this.service.save(body || {});
  }

  @Perm('admin.settings')
  @Put('moments/:id')
  @ApiOperation({ summary: '更新赛事时刻' })
  update(@Param('id') id: string, @Body() body: any) {
    return this.service.save({ ...(body || {}), id: Number(id) });
  }

  @Perm('admin.settings')
  @Delete('moments/:id')
  @ApiOperation({ summary: '删除赛事时刻' })
  remove(@Param('id') id: string) {
    return this.service.remove(Number(id));
  }

  @Perm('admin.settings')
  @Get('contests')
  @ApiOperation({ summary: '赛事合集列表' })
  contests() {
    return this.service.adminContests();
  }

  @Perm('admin.settings')
  @Get('contests/templates/:slug')
  @ApiOperation({ summary: '赛事详情模板' })
  contestTemplate(@Param('slug') slug: string) {
    return this.service.contestTemplate(slug);
  }

  @Perm('admin.settings')
  @Post('contests')
  @ApiOperation({ summary: '新建竞赛详情' })
  createContest(@Body() body: any) {
    return this.service.saveContest(body || {});
  }

  @Perm('admin.settings')
  @Put('contests/:id')
  @ApiOperation({ summary: '更新竞赛详情' })
  updateContest(@Param('id') id: string, @Body() body: any) {
    return this.service.saveContest({ ...(body || {}), id: Number(id) });
  }

  @Perm('admin.settings')
  @Delete('contests/:id')
  @ApiOperation({ summary: '删除竞赛详情' })
  removeContest(@Param('id') id: string) {
    return this.service.removeContest(Number(id));
  }
}
