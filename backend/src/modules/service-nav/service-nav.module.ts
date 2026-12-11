import { Module } from '@nestjs/common';
import { ServiceNavAdminController, ServiceNavPublicController } from './service-nav.controller';
import { ServiceNavService } from './service-nav.service';

@Module({
  controllers: [ServiceNavPublicController, ServiceNavAdminController],
  providers: [ServiceNavService],
  exports: [ServiceNavService],
})
export class ServiceNavModule {}
