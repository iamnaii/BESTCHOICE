import { TOOLTIFY_CUTOVER_AT } from '../imported-sales/tooltify-cutover';
import type { PrismaService } from '../../prisma/prisma.service';
import { ownerPeriods } from './owner-device-periods';
import { OwnerIntakeService } from './owner-intake.service';

// Database double: the native counts read fine, the Tooltify receipt history read fails.
function database(historyFails: boolean) {
  const db = {
    branch: { findMany: jest.fn(async () => [{ id: 'branch' }]) },
    product: { findMany: jest.fn(async () => []) },
    importedStockReceiptBatch: {
      findMany: jest.fn(async () => {
        if (historyFails) throw new Error('history read failed');
        return [];
      }),
    },
    importedStockReceipt: { findMany: jest.fn(async () => []) },
    importedStockReceiptLink: { findMany: jest.fn(async () => []) },
    tradeIn: { count: jest.fn(async () => 0) },
    $queryRaw: jest.fn(async () => [
      { key: 'today', total: 1n },
      { key: 'monthToDate', total: 1n },
      { key: 'previousToDate', total: 2n },
      { key: 'previousMonth', total: 5n },
    ]),
    $transaction: jest.fn(),
  };
  db.$transaction.mockImplementation(async (work: (tx: typeof db) => unknown) => work(db));
  return db;
}

const periods = ownerPeriods(new Date('2026-12-02T10:00:00+07:00'));

describe('OwnerIntakeService.receivedDevices with Tooltify history', () => {
  it('withholds only the pre-cutover windows when the history read fails', async () => {
    const db = database(true);
    const service = new OwnerIntakeService(db as unknown as PrismaService);
    await expect(service.receivedDevices(periods, TOOLTIFY_CUTOVER_AT)).resolves.toEqual({
      today: 1,
      monthToDate: 1,
      previousToDate: null,
      previousMonth: null,
    });
  });

  it('does not read history when every window starts on or after the cutover', async () => {
    const db = database(true);
    const service = new OwnerIntakeService(db as unknown as PrismaService);
    const later = ownerPeriods(new Date('2027-01-15T10:00:00+07:00'));
    await expect(service.receivedDevices(later, TOOLTIFY_CUTOVER_AT)).resolves.toEqual({
      today: 1,
      monthToDate: 1,
      previousToDate: 2,
      previousMonth: 5,
    });
    expect(db.importedStockReceiptBatch.findMany).not.toHaveBeenCalled();
  });
});
