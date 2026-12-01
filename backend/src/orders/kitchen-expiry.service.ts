import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { OrdersGateway } from './realtime/orders.gateway';
import { dateRangeFrom, todayInBolivia } from '../common/utils/timezone';

// Kitchen tickets nobody ever marked ready used to pile up on the screen
// forever: getPendingKitchenOrders filters by kitchen_status 'pending' with no
// time bound, so a ticket from last week still rendered next to the live ones.
//
// A ticket created before the current Bolivia day started is never still
// being cooked, so this closes it the same way the cashier's "Listo" button
// does — kitchen_status 'ready' — which is enough for it to drop out of the
// kitchen query without adding a column or a new status.
//
// Same shape as CashboxService.autoCloseStaleSessions: an hourly check that
// compares against the start of the day rather than a single run at midnight.
// The visible behaviour is identical (no order created today is older than
// today's start, so nothing expires during service hours), but a deploy or an
// outage at 00:00 no longer skips a whole day's cleanup.
@Injectable()
export class KitchenExpiryService {
  private readonly logger = new Logger(KitchenExpiryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settingsService: SettingsService,
    private readonly ordersGateway: OrdersGateway,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async expireStaleKitchenOrders(): Promise<void> {
    const todayStart = new Date(dateRangeFrom(todayInBolivia()));
    const stale = await this.prisma.order.findMany({
      where: {
        kitchenStatus: 'pending',
        cancelledAt: null,
        createdAt: { lt: todayStart },
      },
      select: {
        id: true,
        branchId: true,
        branch: { select: { businessId: true } },
      },
    });
    if (stale.length === 0) return;

    const disabledBusinessIds =
      await this.settingsService.getBusinessIdsWithKitchenAutoExpireDisabled();
    const toExpire = stale.filter(
      (order) => !disabledBusinessIds.has(order.branch.businessId),
    );
    if (toExpire.length === 0) return;

    // last_ready_at is left null on purpose. markOrderReady stamps it, so a
    // null here is what tells an auto-expired ticket apart from one the
    // kitchen actually delivered — no extra column needed for reports.
    await this.prisma.order.updateMany({
      where: { id: { in: toExpire.map((order) => order.id) } },
      data: { kitchenStatus: 'ready' },
    });

    // Kitchen screens already open never refetch on their own. Their
    // order:updated handler drops any order that turns 'ready', so emitting
    // here makes the stale ticket disappear live instead of lingering until
    // someone hits refresh.
    for (const order of toExpire) {
      this.ordersGateway.emitOrderUpdated(order.branchId, {
        id: order.id,
        kitchen_status: 'ready',
        cancelled_at: null,
      });
    }

    this.logger.log(
      `${toExpire.length} ticket(s) de cocina vencido(s) por ser de un día anterior`,
    );
  }
}
