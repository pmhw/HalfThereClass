import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { AdminPermissionGuard } from '@/common/guards/admin-permission.guard';
import { Perm } from '@/modules/admin/admin.permissions';
import { ServiceNavService } from './service-nav.service';

@ApiTags('服务导航')
@Controller('services')
export class ServiceNavPublicController {
  constructor(private readonly service: ServiceNavService) {}

  @Get('nav')
  @ApiOperation({ summary: '服务侧边栏（公开，无需登录）' })
  nav() {
    return this.service.publicNav();
  }

  @Get('items/:id')
  @ApiOperation({ summary: '服务条目详情（公开，无需登录）' })
  item(@Param('id') id: string) {
    return this.service.publicItem(Number(id));
  }
}

@ApiTags('管理后台')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, AdminPermissionGuard)
@Controller('admin/service-nav')
export class ServiceNavAdminController {
  constructor(private readonly service: ServiceNavService) {}

  @Perm('admin.settings')
  @Get()
  @ApiOperation({ summary: '服务导航完整配置' })
  list() {
    return this.service.adminList();
  }

  @Perm('admin.settings')
  @Post('groups')
  @ApiOperation({ summary: '新建/保存分组' })
  saveGroup(@Body() body: any) {
    return this.service.saveGroup(body || {});
  }

  @Perm('admin.settings')
  @Put('groups/:id')
  @ApiOperation({ summary: '更新分组' })
  updateGroup(@Param('id') id: string, @Body() body: any) {
    return this.service.saveGroup({ ...(body || {}), id: Number(id) });
  }

  @Perm('admin.settings')
  @Delete('groups/:id')
  @ApiOperation({ summary: '删除分组' })
  removeGroup(@Param('id') id: string) {
    return this.service.removeGroup(Number(id));
  }

  @Perm('admin.settings')
  @Post('links')
  @ApiOperation({ summary: '新建/保存条目（链接或文章）' })
  saveLink(@Body() body: any) {
    return this.service.saveLink(body || {});
  }

  @Perm('admin.settings')
  @Put('links/:id')
  @ApiOperation({ summary: '更新条目' })
  updateLink(@Param('id') id: string, @Body() body: any) {
    return this.service.saveLink({ ...(body || {}), id: Number(id) });
  }

  @Perm('admin.settings')
  @Delete('links/:id')
  @ApiOperation({ summary: '删除条目' })
  removeLink(@Param('id') id: string) {
    return this.service.removeLink(Number(id));
  }

  @Perm('admin.settings')
  @Post('images')
  @ApiOperation({ summary: '上传服务文章图片' })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  uploadImage(@UploadedFile() file: { buffer?: Buffer; mimetype?: string; originalname?: string }) {
    return this.service.saveImage(file);
  }
}
