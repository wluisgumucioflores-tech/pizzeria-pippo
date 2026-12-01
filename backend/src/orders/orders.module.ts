import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthModule } from '../auth/auth.module';
import { PromotionsModule } from '../promotions/promotions.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SettingsModule } from '../settings/settings.module';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { OrdersGateway } from './realtime/orders.gateway';
import { KitchenExpiryService } from './kitchen-expiry.service';

@Module({
  // ScheduleModule.forRoot() habilita el @Cron de KitchenExpiryService, que
  // cierra los tickets de cocina que quedaron pendientes de un día anterior.
  imports: [
    AuthModule,
    PromotionsModule,
    NotificationsModule,
    SettingsModule,
    ScheduleModule.forRoot(),
  ],
  controllers: [OrdersController],
  providers: [OrdersService, OrdersGateway, KitchenExpiryService],
  // OrdersService is exported for OnlineOrdersModule: confirming a QR request
  // creates the sale through this same service instead of reimplementing one.
  exports: [OrdersGateway, OrdersService],
})
export class OrdersModule {}
