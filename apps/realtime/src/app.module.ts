import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { AvailabilityGateway } from './gateways/availability.gateway';
import { NotificationsGateway } from './gateways/notifications.gateway';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true })],
  providers: [AvailabilityGateway, NotificationsGateway],
})
export class AppModule {}
