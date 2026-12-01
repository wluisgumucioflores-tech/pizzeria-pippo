import { Test, TestingModule } from '@nestjs/testing';
import { KitchenExpiryService } from './kitchen-expiry.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { OrdersGateway } from './realtime/orders.gateway';

const staleOrder = (id: string, branchId = 'br1', businessId = 'biz1') => ({
  id,
  branchId,
  branch: { businessId },
});

describe('KitchenExpiryService', () => {
  let service: KitchenExpiryService;
  let prisma: { order: { findMany: jest.Mock; updateMany: jest.Mock } };
  let settings: { getBusinessIdsWithKitchenAutoExpireDisabled: jest.Mock };
  let gateway: { emitOrderUpdated: jest.Mock };

  beforeEach(async () => {
    prisma = {
      order: {
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    settings = {
      getBusinessIdsWithKitchenAutoExpireDisabled: jest
        .fn()
        .mockResolvedValue(new Set<string>()),
    };
    gateway = { emitOrderUpdated: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        KitchenExpiryService,
        { provide: PrismaService, useValue: prisma },
        { provide: SettingsService, useValue: settings },
        { provide: OrdersGateway, useValue: gateway },
      ],
    }).compile();

    service = module.get(KitchenExpiryService);
  });

  it('only looks at pending, non-cancelled orders created before the current Bolivia day', async () => {
    await service.expireStaleKitchenOrders();

    const where = prisma.order.findMany.mock.calls[0][0].where;
    expect(where.kitchenStatus).toBe('pending');
    expect(where.cancelledAt).toBeNull();
    // Bolivia is UTC-4, so the cutoff instant is 04:00 UTC of the current day.
    expect(where.createdAt.lt.toISOString()).toMatch(/T04:00:00\.000Z$/);
  });

  it('closes the ticket as ready and leaves lastReadyAt untouched', async () => {
    prisma.order.findMany.mockResolvedValue([staleOrder('o1'), staleOrder('o2')]);

    await service.expireStaleKitchenOrders();

    expect(prisma.order.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['o1', 'o2'] } },
      data: { kitchenStatus: 'ready' },
    });
    // A real "Listo" stamps lastReadyAt — an auto-expired ticket must not, or
    // reports could no longer tell them apart.
    expect(prisma.order.updateMany.mock.calls[0][0].data).not.toHaveProperty(
      'lastReadyAt',
    );
  });

  it('emits order:updated per branch so open kitchen screens drop the ticket live', async () => {
    prisma.order.findMany.mockResolvedValue([
      staleOrder('o1', 'br1'),
      staleOrder('o2', 'br2'),
    ]);

    await service.expireStaleKitchenOrders();

    expect(gateway.emitOrderUpdated).toHaveBeenCalledWith('br1', {
      id: 'o1',
      kitchen_status: 'ready',
      cancelled_at: null,
    });
    expect(gateway.emitOrderUpdated).toHaveBeenCalledWith('br2', {
      id: 'o2',
      kitchen_status: 'ready',
      cancelled_at: null,
    });
  });

  it('skips businesses that turned the setting off', async () => {
    prisma.order.findMany.mockResolvedValue([
      staleOrder('o1', 'br1', 'biz1'),
      staleOrder('o2', 'br2', 'biz2'),
    ]);
    settings.getBusinessIdsWithKitchenAutoExpireDisabled.mockResolvedValue(
      new Set(['biz2']),
    );

    await service.expireStaleKitchenOrders();

    expect(prisma.order.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['o1'] } },
      data: { kitchenStatus: 'ready' },
    });
    expect(gateway.emitOrderUpdated).toHaveBeenCalledTimes(1);
  });

  it('writes nothing when there is no stale ticket', async () => {
    await service.expireStaleKitchenOrders();

    expect(
      settings.getBusinessIdsWithKitchenAutoExpireDisabled,
    ).not.toHaveBeenCalled();
    expect(prisma.order.updateMany).not.toHaveBeenCalled();
    expect(gateway.emitOrderUpdated).not.toHaveBeenCalled();
  });

  it('writes nothing when every stale ticket belongs to a business that opted out', async () => {
    prisma.order.findMany.mockResolvedValue([staleOrder('o1', 'br1', 'biz1')]);
    settings.getBusinessIdsWithKitchenAutoExpireDisabled.mockResolvedValue(
      new Set(['biz1']),
    );

    await service.expireStaleKitchenOrders();

    expect(prisma.order.updateMany).not.toHaveBeenCalled();
    expect(gateway.emitOrderUpdated).not.toHaveBeenCalled();
  });
});
