import { Module } from '@nestjs/common';
import { EventsAdminController, EventsPublicController } from './events.controller';
import { EventsService } from './events.service';

@Module({
  controllers: [EventsPublicController, EventsAdminController],
  providers: [EventsService],
  exports: [EventsService],
})
export class EventsModule {}
