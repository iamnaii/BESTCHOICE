import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InstallmentCalculatorCard } from './InstallmentCalculatorCard';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get } }));
type Result = {
  available: boolean;
  monthlyPayment?: number;
  downAmount?: number;
  months?: number;
  minDownPct?: number;
  allowedMonths?: number[];
  defaultMonths?: number;
  atMinimum?: boolean;
  minDownAmount?: number;
};
type Request = {
  params: URLSearchParams;
  signal: AbortSignal;
  resolve: (response: { data: Result }) => void;
  reject: (error: Error) => void;
};
let requests: Request[];
const clients: QueryClient[] = [];
beforeEach(() => {
  requests = [];
  get.mockReset().mockImplementation(
    (url: string, { signal }: { signal: AbortSignal }) =>
      new Promise((resolve, reject) => {
        requests.push({
          params: new URL(url, 'https://example.test').searchParams,
          signal,
          resolve,
          reject,
        });
      }),
  );
});
afterEach(() => clients.splice(0).forEach((client) => client.clear()));
function setup(
  id = 'device-1',
  price = 20000,
  initialDown?: number | null,
  initialMonths?: number | null,
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  clients.push(client);
  const view = (productId: string) => (
    <QueryClientProvider client={client}>
      <InstallmentCalculatorCard
        productId={productId}
        cashPrice={12000}
        installmentPrice={price}
        initialDown={initialDown}
        initialMonths={initialMonths}
      />
    </QueryClientProvider>
  );
  const rendered = render(view(id));
  return { ...rendered, changeDevice: (next: string) => rendered.rerender(view(next)) };
}
const BC_TERM = 'จำนวนงวด เรท 1';
const GFIN_TERM = 'จำนวนงวด เรท 2';
const provider = (request: Request) => request.params.get('provider');
async function answer(batch: Request[], monthlyPayment: number, extra: Partial<Result> = {}) {
  await act(async () =>
    batch.forEach((request) =>
      request.resolve({
        data: {
          available: true,
          monthlyPayment,
          downAmount: 3000,
          months: Number(request.params.get('months') ?? 12),
          allowedMonths: [6, 8, 10, 12],
          ...extra,
        },
      }),
    ),
  );
}

describe('installment quote interactions', () => {
  it('hides stale prices while loading and ignores late responses to older selections', async () => {
    setup();
    await answer(requests.slice(), 1234.56);
    expect(await screen.findAllByText('฿1,235')).toHaveLength(2);
    // ลดดาวน์/งวดของ BESTCHOICE คิดใหม่แค่ BESTCHOICE — GFIN มีงวดของตัวเอง
    fireEvent.change(screen.getByLabelText(BC_TERM), { target: { value: '6' } });
    const older = requests.slice(-1);
    expect(older.map(provider)).toEqual(['BC']);
    expect(screen.getAllByText('฿1,235')).toHaveLength(1);
    expect(screen.getByText('กำลังคำนวณค่างวดล่าสุด…')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(BC_TERM), { target: { value: '8' } });
    const latest = requests.slice(-1);
    expect(older.every((request) => request.signal.aborted)).toBe(true);
    await answer(latest, 2567.89);
    expect(await screen.findAllByText('฿2,568')).toHaveLength(1);
    await answer(older, 9999);
    expect(screen.queryByText('฿9,999')).not.toBeInTheDocument();
    expect(screen.getAllByText('฿2,568')).toHaveLength(1);
  });

  it('distinguishes request errors from unavailable plans and retries only the failed provider', async () => {
    setup();
    await act(async () => {
      requests[0].reject(new Error('offline'));
      requests[1].resolve({ data: { available: false } });
    });
    const retry = await screen.findByRole('button', { name: 'ลองคำนวณ เรท 1 อีกครั้ง' });
    expect(
      screen.getByText('ยังไม่มีแผนผ่อนสำหรับตัวเลือกนี้ ลองเปลี่ยนเงินดาวน์หรืองวด'),
    ).toBeInTheDocument();
    fireEvent.click(retry);
    expect(requests).toHaveLength(3);
    expect(requests[2].params.get('provider')).toBe('BC');
    await answer([requests[2]], 1456);
    expect(await screen.findByText('฿1,456')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /ลองคำนวณ/ })).not.toBeInTheDocument();
  });

  it('sends exact baht to both providers and resets selections when the device changes', async () => {
    const { changeDevice } = setup();
    await answer(requests.slice(), 1290);
    await screen.findAllByText('฿1,290');
    const amount = screen.getByLabelText('เงินดาวน์ เป็นบาท');
    fireEvent.change(amount, { target: { value: '4567' } });
    fireEvent.blur(amount);
    const exact = requests.slice(-2);
    expect(exact.map((request) => request.params.get('provider'))).toEqual(['BC', 'GFIN']);
    expect(
      exact.every(
        (request) =>
          request.params.get('customDownAmount') === '4567' &&
          request.params.get('downPct') === '0.23',
      ),
    ).toBe(true);
    fireEvent.change(screen.getByLabelText(BC_TERM), { target: { value: '6' } });
    changeDevice('device-2');
    expect(screen.getByLabelText(BC_TERM)).toHaveValue('12');
    expect(screen.getByLabelText('เงินดาวน์ เป็นเปอร์เซ็นต์')).toHaveValue(15);
    expect(
      requests
        .slice(-2)
        .every(
          (request) =>
            request.params.get('productId') === 'device-2' &&
            !request.params.has('customDownAmount'),
        ),
    ).toBe(true);
  });

  // final fix F1 — ช่องที่ไม่ได้พิมพ์และไม่ได้เปิดด้วย ?down= ต้องขึ้นเป็นขั้นต่ำเรท 1 เมื่อสูงกว่า 15% (แบบก่อนสาขานี้)
  it('ไม่มี ?down= และยังไม่พิมพ์ → ช่องขึ้นเป็นขั้นต่ำเรท 1 (25%) · เรท 1 ขอใหม่ที่ 0.25 · เรท 2 ยังไม่ส่งดาวน์', async () => {
    setup('device-1', 20000);
    await answer([requests[0]], 2100, { downAmount: 3000, minDownPct: 25 });
    await answer([requests[1]], 1900, {
      downAmount: 0,
      minDownAmount: 0,
      months: 15,
      allowedMonths: [12, 15],
      defaultMonths: 15,
    });
    const pct = screen.getByLabelText('เงินดาวน์ เป็นเปอร์เซ็นต์');
    await waitFor(() => expect(pct).toHaveValue(25));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1300));
    });
    expect(pct).toHaveValue(25);
    expect(screen.getByLabelText('เงินดาวน์ เป็นบาท')).toHaveValue(5000);
    const lastBc = requests.filter((r) => provider(r) === 'BC').at(-1)!;
    expect(lastBc.params.get('downPct')).toBe('0.25');
    expect(
      requests
        .filter((r) => provider(r) === 'GFIN')
        .every((r) => !r.params.has('customDownAmount')),
    ).toBe(true);
  });

  // final fix 2 G2 — ค่าที่ลูกค้าพิมพ์เองต้องไม่ถูกยกขึ้นเป็นขั้นต่ำเรท 1 (guard !downTyped)
  it('พิมพ์ 10% แล้ว BC ตอบขั้นต่ำ 25% → ช่องคง 10 · 2,000 บาท · เรท 2 ส่ง customDownAmount=2000', async () => {
    setup('device-1', 20000);
    await answer([requests[0]], 2100, { downAmount: 3000, minDownPct: 25 });
    await answer([requests[1]], 1900, {
      downAmount: 0,
      minDownAmount: 0,
      months: 15,
      allowedMonths: [12, 15],
      defaultMonths: 15,
    });
    const pct = screen.getByLabelText('เงินดาวน์ เป็นเปอร์เซ็นต์');
    await waitFor(() => expect(pct).toHaveValue(25));
    // คำขอ BC ใหม่ที่เกิดจากการยกขึ้นเป็น 25
    await answer(requests.filter((r) => provider(r) === 'BC').slice(-1), 2100, {
      downAmount: 5000,
      minDownPct: 25,
    });
    fireEvent.change(pct, { target: { value: '10' } });
    fireEvent.blur(pct);
    await answer(requests.filter((r) => provider(r) === 'BC').slice(-1), 2100, {
      downAmount: 5000,
      minDownPct: 25,
      atMinimum: true,
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1300));
    });
    expect(screen.getByLabelText('เงินดาวน์ เป็นเปอร์เซ็นต์')).toHaveValue(10);
    expect(screen.getByLabelText('เงินดาวน์ เป็นบาท')).toHaveValue(2000);
    const lastGfin = requests.filter((r) => provider(r) === 'GFIN').at(-1)!;
    expect(lastGfin.params.get('customDownAmount')).toBe('2000');
  });

  it('เปิดด้วย ?down=2000 → ช่องคง 2000 แม้ขั้นต่ำเรท 1 25% (ค่าที่ส่งมาไม่ถูกยก)', async () => {
    setup('device-1', 20000, 2000);
    await answer([requests[0]], 2100, { downAmount: 5000, minDownPct: 25, atMinimum: true });
    await answer([requests[1]], 1900, {
      downAmount: 2000,
      minDownAmount: 0,
      months: 15,
      allowedMonths: [12, 15],
      defaultMonths: 15,
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1300));
    });
    expect(screen.getByLabelText('เงินดาวน์ เป็นบาท')).toHaveValue(2000);
    expect(requests).toHaveLength(2);
  });

  it('uses the server minimum and clamps committed down payments to that floor', async () => {
    setup();
    await answer(requests.slice(), 1290, { minDownPct: 25, downAmount: 5000 });
    const pct = screen.getByLabelText('เงินดาวน์ เป็นเปอร์เซ็นต์');
    await waitFor(() => expect(pct).toHaveAttribute('min', '25'));
    fireEvent.change(pct, { target: { value: '10' } });
    fireEvent.blur(pct);
    expect(pct).toHaveValue(25);
    expect(requests.slice(-2).every((request) => request.params.get('downPct') === '0.25')).toBe(
      true,
    );
  });
  it('rounds the percentage-derived minimum and prefill up to the next 100 baht', async () => {
    setup('device-1', 25900);
    await answer(requests.slice(), 1290, { minDownPct: 15, downAmount: 3900 });
    expect(
      await screen.findByText('พิมพ์เป็น % หรือเป็นบาทก็ได้ · ขั้นต่ำ 15% (฿3,900)'),
    ).toBeInTheDocument();
    const pct = screen.getByLabelText('เงินดาวน์ เป็นเปอร์เซ็นต์');
    fireEvent.change(pct, { target: { value: '20' } });
    fireEvent.blur(pct);
    await waitFor(() => expect(screen.getByLabelText('เงินดาวน์ เป็นบาท')).toHaveValue(5200));
  });
  it('offers only the terms that have an interest rate (from the BC answer)', async () => {
    setup();
    await answer(requests.slice(), 3139, { allowedMonths: [10, 12] });
    const select = screen.getByLabelText(BC_TERM);
    await waitFor(() =>
      expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['10 งวด', '12 งวด']),
    );
  });

  it('moves to 12, else the first allowed term, when the current term has no rate', async () => {
    setup();
    await answer(requests.slice(), 3139, { allowedMonths: [10] });
    await waitFor(() => expect(screen.getByLabelText(BC_TERM)).toHaveValue('10'));
    expect(requests.slice(-1).map((r) => [provider(r), r.params.get('months')])).toEqual([['BC', '10']]);
  });

  // final manual check B2 — GFIN ใช้งวดของฝั่ง GFIN (iPhone 17 Pro: 15 งวด ตรงกับหน้า "ราคาและเรทผ่อน" / บอท / สติกเกอร์)
  it('GFIN: first request has no term — the server picks the staff-quote term · options come from the GFIN answer', async () => {
    setup('device-17pro', 39000);
    const [bc, gfin] = requests;
    expect(provider(bc)).toBe('BC');
    expect(bc.params.get('months')).toBe('12');
    expect(provider(gfin)).toBe('GFIN');
    expect(gfin.params.has('months')).toBe(false);
    await answer([bc], 3424, { allowedMonths: [10, 12], downAmount: 5900 });
    await answer([gfin], 4403, { months: 15, allowedMonths: [10, 12, 15], defaultMonths: 15, downAmount: 9700 });
    const gfinSelect = await screen.findByLabelText(GFIN_TERM);
    expect(within(gfinSelect).getAllByRole('option').map((o) => o.textContent)).toEqual(['10 งวด', '12 งวด', '15 งวด']);
    expect(gfinSelect).toHaveValue('15');
    expect(within(screen.getByLabelText(BC_TERM)).getAllByRole('option').map((o) => o.textContent)).toEqual([
      '10 งวด',
      '12 งวด',
    ]);
    expect(screen.getByText('฿4,403')).toBeInTheDocument();
    expect(screen.getByText('ดาวน์ ฿9,700 · 15 งวด')).toBeInTheDocument();
  });

  it('GFIN: picking a GFIN term asks only GFIN for that term', async () => {
    setup('device-17pro', 39000);
    await answer([requests[0]], 3424, { allowedMonths: [10, 12] });
    await answer([requests[1]], 4403, { months: 15, allowedMonths: [10, 12, 15], defaultMonths: 15 });
    const before = requests.length;
    fireEvent.change(await screen.findByLabelText(GFIN_TERM), { target: { value: '12' } });
    const asked = requests.slice(before);
    expect(asked.map((r) => [provider(r), r.params.get('months')])).toEqual([['GFIN', '12']]);
    expect(screen.getByLabelText(BC_TERM)).toHaveValue('12');
  });

  it('shows the monthly payment rounded up to whole baht', async () => {
    setup();
    await answer(requests.slice(), 3138.66);
    expect(await screen.findAllByText('฿3,139')).toHaveLength(2);
  });

  // สเปค 2026-11-25 หัวข้อ 7 — เรท 2 เปิดที่ค่าตั้งต้นของมัน (ตรงกับการ์ดหน้ารวม) จนกว่าลูกค้าจะแก้ช่องเงินดาวน์
  it('เรท 2: คำขอแรกไม่ส่ง % ดาวน์ · ลูกค้าแก้ช่องเงินดาวน์แล้วส่งทั้งสองเรท', async () => {
    setup();
    const [bc, gfin] = requests;
    expect(bc.params.get('downPct')).toBe('0.15');
    expect(gfin.params.has('downPct')).toBe(false);
    expect(gfin.params.has('customDownAmount')).toBe(false);
    await answer(requests.slice(), 1290);
    const amount = screen.getByLabelText('เงินดาวน์ เป็นบาท');
    fireEvent.change(amount, { target: { value: '4567' } });
    fireEvent.blur(amount);
    const after = requests.slice(-2);
    expect(after.map(provider)).toEqual(['BC', 'GFIN']);
    expect(after.every((r) => r.params.get('downPct') === '0.23')).toBe(true);
  });

  it('เรท 2 ดาวน์ 0 → ป้าย "ฟรีดาวน์" และบรรทัด "ไม่ต้องวางดาวน์"', async () => {
    setup();
    await answer([requests[0]], 2890, { downAmount: 4485 });
    await answer([requests[1]], 4061, { downAmount: 0, months: 15, allowedMonths: [12, 15], defaultMonths: 15 });
    expect(await screen.findByText('ฟรีดาวน์')).toBeInTheDocument();
    expect(screen.getByText('ไม่ต้องวางดาวน์ · 15 งวด')).toBeInTheDocument();
    expect(screen.getByText('ค่างวดต่ำกว่า')).toBeInTheDocument();
    expect(screen.getByText('ผ่อนจบเร็วกว่า')).toBeInTheDocument();
    expect(screen.queryByText('ดาวน์น้อยกว่า')).not.toBeInTheDocument();
  });

  it('สองเรทต่างกัน → ป้ายบอกความต่างตามตัวเลขจริง ไม่มีชื่อผู้ให้ผ่อน ไม่มียอดรวม', async () => {
    const { container } = setup();
    await answer([requests[0]], 4848, { downAmount: 6000 });
    await answer([requests[1]], 4821, { downAmount: 5900, months: 15, allowedMonths: [12, 15], defaultMonths: 15 });
    expect(await screen.findByText('ดาวน์น้อยกว่า')).toBeInTheDocument();
    expect(screen.getByText('ค่างวดต่ำกว่า')).toBeInTheDocument();
    expect(screen.getByText('ผ่อนจบเร็วกว่า')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/GFIN|BESTCHOICE|รวมจ่าย/);
  });
});

// สเปค 2026-11-30 หัวข้อ 6 (แทนคำตัดสิน ข1) — เปิดจากการ์ดหน้ารวมที่ลูกค้าพิมพ์เงินดาวน์ไว้ (?down=)
describe('เปิดด้วยเงินดาวน์จากหน้ารวม (initialDown)', () => {
  it('ทั้งสองเรทขอที่เงินดาวน์นั้น (เรท 2 เป็นบาท) · ไม่นับว่าลูกค้าแก้ช่อง', async () => {
    setup('device-1', 20000, 5000);
    const [bc, gfin] = requests;
    expect(provider(bc)).toBe('BC');
    expect(bc.params.get('customDownAmount')).toBe('5000');
    expect(bc.params.get('downPct')).toBe('0.25');
    expect(provider(gfin)).toBe('GFIN');
    expect(gfin.params.get('customDownAmount')).toBe('5000');
    // downPct ยังส่ง — API รุ่นเก่าคิดเรท 2 จาก %
    expect(gfin.params.get('downPct')).toBe('0.25');
    expect(screen.getByLabelText('เงินดาวน์ เป็นบาท')).toHaveValue(5000);
    await answer([bc], 1960, { downAmount: 5000 });
    await answer([gfin], 4061, {
      downAmount: 5000,
      minDownAmount: 0,
      months: 15,
      allowedMonths: [12, 15],
      defaultMonths: 15,
    });
    expect(await screen.findByText('ดาวน์ ฿5,000 · 15 งวด')).toBeInTheDocument();
    expect(screen.getByText('ดาวน์ ฿5,000 · 12 งวด')).toBeInTheDocument();
    expect(requests).toHaveLength(2);

    const amount = screen.getByLabelText('เงินดาวน์ เป็นบาท');
    fireEvent.change(amount, { target: { value: '6000' } });
    fireEvent.blur(amount);
    const after = requests.slice(-2);
    expect(after.map(provider)).toEqual(['BC', 'GFIN']);
    expect(after.every((r) => r.params.get('customDownAmount') === '6000')).toBe(true);
  });

  it('เกินเพดาน 90% ของราคาผ่อน → ใช้เพดาน ทั้งสองเรท', () => {
    setup('device-1', 20000, 50000);
    const [bc, gfin] = requests;
    expect(bc.params.get('customDownAmount')).toBe('18000');
    expect(bc.params.get('downPct')).toBe('0.9');
    expect(gfin.params.get('customDownAmount')).toBe('18000');
    expect(screen.getByLabelText('เงินดาวน์ เป็นบาท')).toHaveValue(18000);
  });

  it('ต่ำกว่าขั้นต่ำเรท 1 แต่ไม่ต่ำกว่าเรท 2 → ช่องคงเงินที่ใส่ · เรท 1 ป้ายขั้นต่ำจาก server · เรท 2 ที่เงินนั้น', async () => {
    setup('device-1', 20000, 1000);
    const [bc, gfin] = requests;
    expect(bc.params.get('customDownAmount')).toBe('1000');
    expect(gfin.params.get('customDownAmount')).toBe('1000');
    await answer([bc], 2100, { downAmount: 3000, atMinimum: true, minDownPct: 15 });
    await answer([gfin], 1800, {
      downAmount: 1000,
      minDownAmount: 0,
      months: 15,
      allowedMonths: [12, 15],
      defaultMonths: 15,
    });
    expect(await screen.findByText('ดาวน์ขั้นต่ำ ฿3,000 · 12 งวด')).toBeInTheDocument();
    expect(screen.getByText('ดาวน์ ฿1,000 · 15 งวด')).toBeInTheDocument();
    expect(
      screen.getByText('พิมพ์เป็น % หรือเป็นบาทก็ได้ · ขั้นต่ำ เรท 1 ฿3,000 · เรท 2 ไม่ต้องวางดาวน์'),
    ).toBeInTheDocument();
    // ไม่ดีดขึ้นเป็นขั้นต่ำเรท 1 หลังค่านิ่ง (~0.9 วินาที)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1300));
    });
    expect(screen.getByLabelText('เงินดาวน์ เป็นบาท')).toHaveValue(1000);
    expect(requests).toHaveLength(2);
  });

  it('API รุ่นเก่า (ไม่มี minDownAmount) → ช่องปรับขึ้นเป็นขั้นต่ำเรท 1 แบบเดิม', async () => {
    setup('device-1', 20000, 1000);
    const [bc, gfin] = requests;
    expect(
      screen.queryByText('ต่ำกว่าขั้นต่ำ — กำลังปรับขึ้นเป็น 15% (฿3,000)'),
    ).not.toBeInTheDocument(); // ยังไม่รู้ขั้นต่ำเรท 2 — ยังไม่เตือน
    await act(async () => {
      bc.resolve({ data: { available: false, minDownPct: 15, allowedMonths: [6, 8, 10, 12] } });
    });
    await answer([gfin], 4061, {
      downAmount: 0,
      months: 15,
      allowedMonths: [12, 15],
      defaultMonths: 15,
    });
    expect(
      await screen.findByText('ต่ำกว่าขั้นต่ำ — กำลังปรับขึ้นเป็น 15% (฿3,000)'),
    ).toBeInTheDocument();
    await waitFor(
      () => {
        const lastBc = requests.filter((r) => provider(r) === 'BC').slice(-1)[0];
        expect(lastBc.params.get('downPct')).toBe('0.15');
        expect(['3000', null]).toContain(lastBc.params.get('customDownAmount'));
      },
      { timeout: 3000 },
    );
    expect(screen.getByLabelText('เงินดาวน์ เป็นบาท')).toHaveValue(3000);
  });

  it('ไม่ส่ง / 0 / ไม่ใช่จำนวนเต็ม → พฤติกรรมเดิม (ดาวน์ขั้นต่ำเป็น % · เรท 2 ไม่ส่งดาวน์)', () => {
    for (const bad of [undefined, null, 0, 12.5]) {
      requests.length = 0;
      const view = setup('device-1', 20000, bad);
      const [bc, gfin] = requests;
      expect(bc.params.get('downPct')).toBe('0.15');
      expect(bc.params.has('customDownAmount')).toBe(false);
      expect(gfin.params.has('downPct')).toBe(false);
      expect(gfin.params.has('customDownAmount')).toBe(false);
      view.unmount();
    }
  });
});

describe('ช่องเงินดาวน์ใช้ขั้นต่ำที่ต่ำกว่าของสองเรท (สเปค 2026-11-30)', () => {
  it('พิมพ์ต่ำกว่าขั้นต่ำเรท 1 ได้ถึงขั้นต่ำเรท 2 · ต่ำกว่านั้นปรับขึ้นเป็นขั้นต่ำเรท 2', async () => {
    setup();
    await answer([requests[0]], 2100, { downAmount: 3000, minDownPct: 15 });
    await answer([requests[1]], 1900, {
      downAmount: 900,
      minDownAmount: 900,
      months: 15,
      allowedMonths: [12, 15],
      defaultMonths: 15,
    });
    expect(
      await screen.findByText('พิมพ์เป็น % หรือเป็นบาทก็ได้ · ขั้นต่ำ เรท 1 ฿3,000 · เรท 2 ฿900'),
    ).toBeInTheDocument();
    const amount = screen.getByLabelText('เงินดาวน์ เป็นบาท');
    fireEvent.change(amount, { target: { value: '2000' } });
    fireEvent.blur(amount);
    expect(amount).toHaveValue(2000);
    const after = requests.slice(-2);
    expect(after.map(provider)).toEqual(['BC', 'GFIN']);
    expect(after.every((r) => r.params.get('customDownAmount') === '2000')).toBe(true);

    fireEvent.change(amount, { target: { value: '500' } });
    fireEvent.blur(amount);
    expect(amount).toHaveValue(900);
  });

  it('ลูกค้าพิมพ์ช่อง % → เรท 2 ได้บาทของ % นั้น (ปัดขึ้นหลักร้อย)', async () => {
    setup();
    await answer(requests.slice(), 1290);
    const pct = screen.getByLabelText('เงินดาวน์ เป็นเปอร์เซ็นต์');
    fireEvent.change(pct, { target: { value: '23' } });
    fireEvent.blur(pct);
    const gfin = requests.slice(-1)[0];
    expect(provider(gfin)).toBe('GFIN');
    expect(gfin.params.get('downPct')).toBe('0.23');
    expect(gfin.params.get('customDownAmount')).toBe('4600');
  });
});

describe('ขั้นต่ำเทียบเป็นบาท — ราคา 27,900 · ขั้นต่ำเรท 2 ฿900 (ไม่ใช่ % ปัดขึ้น)', () => {
  const settle = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1300));
    });
  async function ready(initialDown?: number | null) {
    setup('device-1', 27900, initialDown);
    await answer([requests[0]], 2100, { downAmount: 4200, minDownPct: 15 });
    await answer([requests[1]], 1900, {
      downAmount: 900,
      minDownAmount: 900,
      months: 15,
      allowedMonths: [12, 15],
      defaultMonths: 15,
    });
    await screen.findByText(/เรท 2 ฿900/, undefined, { timeout: 3000 });
  }

  it('ค่าตั้งต้น ?down=900 → ช่องบาทคง 900 · ไม่ส่ง 1200/0.04 · ไม่มีคำเตือน', async () => {
    await ready(900);
    await settle();
    expect(screen.getByLabelText('เงินดาวน์ เป็นบาท')).toHaveValue(900);
    expect(requests.some((r) => r.params.get('customDownAmount') === '1200')).toBe(false);
    expect(requests.some((r) => r.params.get('downPct') === '0.04')).toBe(false);
    expect(screen.queryByText(/ต่ำกว่าขั้นต่ำ/)).not.toBeInTheDocument();
  });

  it('พิมพ์ 950 ในช่องบาทแล้ว blur → คง 950 · เรท 2 ได้ 950', async () => {
    await ready();
    const amount = screen.getByLabelText('เงินดาวน์ เป็นบาท');
    fireEvent.change(amount, { target: { value: '950' } });
    fireEvent.blur(amount);
    await settle();
    expect(amount).toHaveValue(950);
    const lastGfin = requests.filter((r) => provider(r) === 'GFIN').slice(-1)[0];
    expect(lastGfin.params.get('customDownAmount')).toBe('950');
  });

  it('เรท 2 ตอบดาวน์ 1,000 (ปัดขึ้นหลักร้อย) โดยไม่มีธง → "ดาวน์" ไม่ใช่ "ดาวน์ขั้นต่ำ" (ป้ายจากธง ไม่ใช่การเทียบตัวเลข)', async () => {
    await ready();
    const amount = screen.getByLabelText('เงินดาวน์ เป็นบาท');
    fireEvent.change(amount, { target: { value: '950' } });
    fireEvent.blur(amount);
    const lastGfin = requests.filter((r) => provider(r) === 'GFIN').slice(-1)[0];
    expect(lastGfin.params.get('customDownAmount')).toBe('950');
    await answer([lastGfin], 1890, {
      downAmount: 1000,
      minDownAmount: 900,
      months: 15,
      allowedMonths: [12, 15],
      defaultMonths: 15,
    });
    expect(await screen.findByText('ดาวน์ ฿1,000 · 15 งวด')).toBeInTheDocument();
    expect(screen.queryByText(/ดาวน์ขั้นต่ำ ฿1,000/)).not.toBeInTheDocument();
  });

  it('พิมพ์ 2 ในช่อง % → เตือน 3% (฿900) แล้วปรับเป็น 3% / 900', async () => {
    await ready();
    const pct = screen.getByLabelText('เงินดาวน์ เป็นเปอร์เซ็นต์');
    fireEvent.change(pct, { target: { value: '2' } });
    expect(
      await screen.findByText('ต่ำกว่าขั้นต่ำ — กำลังปรับขึ้นเป็น 3% (฿900)'),
    ).toBeInTheDocument();
    await settle();
    expect(pct).toHaveValue(3);
    expect(screen.getByLabelText('เงินดาวน์ เป็นบาท')).toHaveValue(900);
  });

  it('พิมพ์ 3 ในช่อง % → ไม่เตือน คง 3 · ช่องบาท 900', async () => {
    await ready();
    const pct = screen.getByLabelText('เงินดาวน์ เป็นเปอร์เซ็นต์');
    fireEvent.change(pct, { target: { value: '3' } });
    expect(screen.queryByText(/ต่ำกว่าขั้นต่ำ/)).not.toBeInTheDocument();
    await settle();
    expect(pct).toHaveValue(3);
    expect(screen.getByLabelText('เงินดาวน์ เป็นบาท')).toHaveValue(900);
    expect(screen.queryByText(/ต่ำกว่าขั้นต่ำ/)).not.toBeInTheDocument();
  });

  it('API รุ่นเก่า ราคา 6,000 · พิมพ์ 14 → ปรับเป็น 15% (฿900) ตามกฎ % ของเรท 1', async () => {
    setup('device-1', 6000);
    await answer(requests.slice(), 500, { downAmount: 900, minDownPct: 15 });
    await screen.findByText(/ขั้นต่ำ 15% \(฿900\)/);
    const pct = screen.getByLabelText('เงินดาวน์ เป็นเปอร์เซ็นต์');
    fireEvent.change(pct, { target: { value: '14' } });
    expect(
      await screen.findByText('ต่ำกว่าขั้นต่ำ — กำลังปรับขึ้นเป็น 15% (฿900)'),
    ).toBeInTheDocument();
    await settle();
    expect(pct).toHaveValue(15);
    // 14 ที่พิมพ์ไม่เคยถึงเรท 1 — ถูกปรับเป็น 15 ก่อนส่ง
    const sentToBc = requests.filter((r) => provider(r) === 'BC');
    expect(sentToBc.every((r) => r.params.get('downPct') !== '0.14')).toBe(true);
  });

  it('พิมพ์ % ซ้ำค่าเดิม (15) แล้ว blur → ถือว่าแก้แล้ว · เรท 2 ได้ downPct/customDownAmount', async () => {
    await ready();
    const pct = screen.getByLabelText('เงินดาวน์ เป็นเปอร์เซ็นต์');
    expect(pct).toHaveValue(15);
    // React ไม่ยิง onChange เมื่อค่าไม่เปลี่ยน — พิมพ์ผ่าน 1 ก่อน แล้วกลับมา 15 เหมือนลูกค้าจริง
    fireEvent.change(pct, { target: { value: '1' } });
    fireEvent.change(pct, { target: { value: '15' } });
    fireEvent.blur(pct);
    await settle();
    const lastGfin = requests.filter((r) => provider(r) === 'GFIN').slice(-1)[0];
    expect(lastGfin.params.get('downPct')).toBe('0.15');
    // 15% ของ 27,900 = 4,185 → ปัดขึ้นหลักร้อย 4,200
    expect(lastGfin.params.get('customDownAmount')).toBe('4200');
  });

  it('ค่า % ที่เป็นเสียงสะท้อน (?down=900) แค่ focus/blur ไม่พิมพ์ → ไม่ commit ใหม่', async () => {
    await ready(900);
    await settle();
    const before = requests.length;
    const pct = screen.getByLabelText('เงินดาวน์ เป็นเปอร์เซ็นต์');
    fireEvent.focus(pct);
    fireEvent.blur(pct);
    await settle();
    expect(requests).toHaveLength(before);
    expect(screen.getByLabelText('เงินดาวน์ เป็นบาท')).toHaveValue(900);
  });

  it('ค่าตั้งต้น ?down=500 → ช่องบาทปรับเป็น 900 · ช่อง % โชว์เสียงสะท้อน 3', async () => {
    await ready(500);
    await settle();
    expect(screen.getByLabelText('เงินดาวน์ เป็นบาท')).toHaveValue(900);
    expect(screen.getByLabelText('เงินดาวน์ เป็นเปอร์เซ็นต์')).toHaveValue(3);
  });
});

describe('เปิดด้วยจำนวนงวดจากการ์ด (initialMonths)', () => {
  it('เรท 1 ขอที่งวดนั้น · เรท 2 ไม่ส่งงวดและไม่ส่งดาวน์ · ไม่นับว่าลูกค้าแก้ช่องเงินดาวน์', async () => {
    setup('device-1', 20000, null, 6);
    const [bc, gfin] = requests;
    expect(provider(bc)).toBe('BC');
    expect(bc.params.get('months')).toBe('6');
    expect(provider(gfin)).toBe('GFIN');
    expect(gfin.params.has('months')).toBe(false);
    expect(gfin.params.has('downPct')).toBe(false);
    expect(gfin.params.has('customDownAmount')).toBe(false);
    await answer([bc], 1960);
    await answer([gfin], 4061, { months: 15, allowedMonths: [12, 15], defaultMonths: 15 });
    expect(screen.getByLabelText(BC_TERM)).toHaveValue('6');
    expect(requests).toHaveLength(2);
  });

  it('งวดที่ส่งมาไม่อยู่ในงวดที่เรท 1 รับ → ใช้กติกาเดิม (12 ถ้ามี) ไม่ค้างที่งวดนั้น', async () => {
    setup('device-1', 20000, null, 7);
    const [bc, gfin] = requests;
    expect(bc.params.get('months')).toBe('7');
    await answer([bc], 1960);
    await answer([gfin], 4061, { allowedMonths: [12, 15], defaultMonths: 15 });
    await waitFor(() => expect(requests.at(-1)!.params.get('months')).toBe('12'));
    expect(screen.getByLabelText(BC_TERM)).toHaveValue('12');
  });

  it('ไม่ส่ง / null → เปิดที่ 12 เหมือนเดิม', () => {
    setup('device-1', 20000, null, null);
    expect(requests[0].params.get('months')).toBe('12');
  });
});

describe('ดาวน์ขั้นต่ำเรท 1 รายรุ่นจาก server (minDownAmount ของเรท 1)', () => {
  // ราคาผ่อน 19,900 · 15% = 3,000 · ดาวน์รายรุ่น 5,000
  it('ยังไม่แตะช่อง → ช่องขึ้นเป็น 5,000 บาท · เรท 1 ขอใหม่ด้วย customDownAmount=5000 · เรท 2 ยังไม่ส่งดาวน์', async () => {
    setup('device-1', 19900);
    await answer([requests[0]], 1900, { downAmount: 5000, minDownPct: 15, minDownAmount: 5000 });
    await answer([requests[1]], 1800, {
      downAmount: 0,
      minDownAmount: 0,
      months: 15,
      allowedMonths: [12, 15],
      defaultMonths: 15,
    });
    await waitFor(() => expect(screen.getByLabelText('เงินดาวน์ เป็นบาท')).toHaveValue(5000));
    expect(screen.getByLabelText('เงินดาวน์ เป็นเปอร์เซ็นต์')).toHaveValue(25);
    const lastBc = requests.filter((r) => provider(r) === 'BC').at(-1)!;
    expect(lastBc.params.get('customDownAmount')).toBe('5000');
    expect(
      requests.filter((r) => provider(r) === 'GFIN').every((r) => !r.params.has('customDownAmount')),
    ).toBe(true);
  });

  it('ข้อความขั้นต่ำเป็นบาทของเรท 1 (ไม่ใช่ 15%) เมื่อเรท 2 คิดไม่ได้', async () => {
    setup('device-1', 19900);
    await answer([requests[0]], 1900, { downAmount: 5000, minDownPct: 15, minDownAmount: 5000 });
    await act(async () => requests[1].resolve({ data: { available: false } }));
    expect(
      await screen.findByText('พิมพ์เป็น % หรือเป็นบาทก็ได้ · ขั้นต่ำ ฿5,000'),
    ).toBeInTheDocument();
  });

  it('เรท 2 ไม่ต้องวางดาวน์ → ข้อความ "ขั้นต่ำ เรท 1 ฿5,000 · เรท 2 ไม่ต้องวางดาวน์"', async () => {
    setup('device-1', 19900);
    await answer([requests[0]], 1900, { downAmount: 5000, minDownPct: 15, minDownAmount: 5000 });
    await answer([requests[1]], 1800, { downAmount: 0, minDownAmount: 0 });
    expect(
      await screen.findByText('พิมพ์เป็น % หรือเป็นบาทก็ได้ · ขั้นต่ำ เรท 1 ฿5,000 · เรท 2 ไม่ต้องวางดาวน์'),
    ).toBeInTheDocument();
  });

  it('เรท 2 ขั้นต่ำสูงกว่า → พิมพ์ 20% (3,980→4,000) เตือนแล้วปรับเป็น 25% (฿5,000)', async () => {
    setup('device-1', 19900);
    await answer([requests[0]], 1900, { downAmount: 5000, minDownPct: 15, minDownAmount: 5000 });
    await answer([requests[1]], 1800, { downAmount: 6000, minDownAmount: 6000 });
    const pct = screen.getByLabelText('เงินดาวน์ เป็นเปอร์เซ็นต์');
    fireEvent.change(pct, { target: { value: '20' } });
    expect(await screen.findByText('ต่ำกว่าขั้นต่ำ — กำลังปรับขึ้นเป็น 25% (฿5,000)')).toBeInTheDocument();
    fireEvent.blur(pct);
    expect(pct).toHaveValue(25);
  });

  it('server ส่ง minDownAmount ไม่สูงกว่าขั้นต่ำ % → พฤติกรรมเดิม (ช่องเป็น %)', async () => {
    setup('device-1', 19900);
    await answer([requests[0]], 1900, { downAmount: 3000, minDownPct: 15, minDownAmount: 3000 });
    await answer([requests[1]], 1800, { downAmount: 0, minDownAmount: 0 });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.getByLabelText('เงินดาวน์ เป็นเปอร์เซ็นต์')).toHaveValue(15);
    expect(requests.filter((r) => provider(r) === 'BC')).toHaveLength(1);
  });
});
