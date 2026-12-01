import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import BundleSearch, { type BundleProduct } from './BundleSearch';
import { formLabelClass } from '@/components/ui/form-styles';

const apiGet = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', () => ({
  default: { get: apiGet, post: vi.fn() },
  getErrorMessage: (error: Error) => error.message,
}));
// ค้นหาทันทีที่พิมพ์ (ไม่รอ timer ของ debounce)
vi.mock('@/hooks/useDebounce', () => ({ useDebounce: (v: unknown) => v }));

const CASE: BundleProduct = {
  id: 'acc-1', name: 'เคสใส iPhone 15', brand: 'Generic', model: 'เคสใส', imeiSerial: null, category: 'ACCESSORY',
};

function Harness({ branchId }: { branchId?: string }) {
  const [search, setSearch] = useState('');
  const [bundle, setBundle] = useState<BundleProduct[]>([]);
  return (
    <BundleSearch
      bundleSearch={search}
      setBundleSearch={setSearch}
      bundleProducts={bundle}
      excludeIds={bundle.map((p) => p.id)}
      onAddBundle={(p) => setBundle((prev) => [...prev, p])}
      onRemoveBundle={(id) => setBundle((prev) => prev.filter((p) => p.id !== id))}
      branchId={branchId}
    />
  );
}

function renderHarness(branchId?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <Harness branchId={branchId} />
    </QueryClientProvider>,
  );
}

describe('BundleSearch — ของแถมเลือกได้เฉพาะอุปกรณ์เสริม (คำตัดสินเจ้าของ 2026-09-20)', () => {
  beforeEach(() => {
    apiGet.mockReset();
    apiGet.mockResolvedValue({ data: { data: [CASE] } });
  });

  it('ค้นหาด้วยตัวกรองหมวดอุปกรณ์เสริม — มือถือ/แท็บเล็ตไม่ขึ้นในช่องของแถม', async () => {
    renderHarness();
    fireEvent.change(screen.getByPlaceholderText(/ค้นหาของแถม/), { target: { value: 'เคส' } });

    expect(await screen.findByText('เคสใส iPhone 15')).toBeInTheDocument();
    expect(apiGet).toHaveBeenCalledWith('/products', {
      params: { search: 'เคส', status: 'IN_STOCK', category: 'ACCESSORY', limit: '10' },
    });
  });

  it('บอกพนักงานตรง ๆ ว่าช่องนี้รับเฉพาะอุปกรณ์เสริม', () => {
    renderHarness();
    expect(screen.getByText(/เลือกได้เฉพาะอุปกรณ์เสริม/)).toBeInTheDocument();
  });

  it('ค้นไม่เจอ → ข้อความบอกว่าไม่พบ "อุปกรณ์เสริม" (ไม่ใช่ "สินค้า" — มือถือถูกกรองออกโดยตั้งใจ)', async () => {
    apiGet.mockResolvedValue({ data: { data: [] } });
    renderHarness();
    fireEvent.change(screen.getByPlaceholderText(/ค้นหาของแถม/), { target: { value: 'iPhone' } });

    expect(await screen.findByText(/ไม่พบอุปกรณ์เสริม "iPhone"/)).toBeInTheDocument();
  });

  it('หน้าสัญญาส่งสาขามา → ค้นเฉพาะอุปกรณ์เสริมของสาขานั้น', async () => {
    renderHarness('br-9');
    fireEvent.change(screen.getByPlaceholderText(/ค้นหาของแถม/), { target: { value: 'เคส' } });
    await screen.findByText('เคสใส iPhone 15');
    expect(apiGet).toHaveBeenCalledWith('/products', {
      params: { search: 'เคส', status: 'IN_STOCK', category: 'ACCESSORY', limit: '10', branchId: 'br-9' },
    });
  });

  it('เลือกแล้วขึ้นในรายการของแถม และกด "นำออก" ได้', async () => {
    renderHarness();
    fireEvent.change(screen.getByPlaceholderText(/ค้นหาของแถม/), { target: { value: 'เคส' } });
    fireEvent.click(await screen.findByRole('button', { name: /เคสใส iPhone 15/ }));
    expect(screen.getByRole('button', { name: 'นำออก' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'นำออก' }));
    expect(screen.queryByRole('button', { name: 'นำออก' })).not.toBeInTheDocument();
  });
});

describe('BundleSearch — หน้า POS ส่งเครื่องหลักมา: ค้นของแถมทีละแบบ (spec 4.4)', () => {
  const DEVICE = { id: 'phone-15', brand: 'Apple', model: 'iPhone 15', category: 'PHONE_NEW' };
  // หนึ่งแถวต่อแบบ — ชิ้นตัวแทน = ชิ้นที่รับเข้าก่อน (unitIds[0])
  const FILM_KIND: BundleProduct = {
    id: 'film-u0',
    name: 'ฟิล์มกระจก iPhone 15',
    brand: 'Apple',
    model: 'iPhone 15',
    imeiSerial: 'SN-F0',
    category: 'ACCESSORY',
    compatibleGroup: {
      key: '["ฟิล์มกระจก iPhone 15"]',
      available: 5,
      unitIds: ['film-u0', 'film-u1', 'film-u2'],
    },
  };
  const CASE_KIND: BundleProduct = {
    id: 'case-u0',
    name: 'เคสใส iPhone 15',
    brand: 'Apple',
    model: 'iPhone 15',
    imeiSerial: null,
    category: 'ACCESSORY',
    compatibleGroup: { key: '["เคสใส iPhone 15"]', available: 2, unitIds: ['case-u0', 'case-u1'] },
  };

  function PosHarness({
    initial = [],
    onAdd,
  }: {
    initial?: BundleProduct[];
    onAdd?: (p: BundleProduct) => void;
  }) {
    const [search, setSearch] = useState('');
    const [bundle, setBundle] = useState<BundleProduct[]>(initial);
    return (
      <BundleSearch
        bundleSearch={search}
        setBundleSearch={setSearch}
        bundleProducts={bundle}
        excludeIds={[...bundle.map((p) => p.id), DEVICE.id]}
        onAddBundle={(p) => {
          onAdd?.(p);
          setBundle((prev) => [...prev, p]);
        }}
        onRemoveBundle={(id) => setBundle((prev) => prev.filter((p) => p.id !== id))}
        branchId="br-1"
        device={DEVICE}
      />
    );
  }

  beforeEach(() => {
    apiGet.mockReset();
    apiGet.mockResolvedValue({ data: { data: [FILM_KIND, CASE_KIND], total: 2 } });
  });

  it('ขอผลแบบจัดกลุ่ม (groupCompatible) และแต่ละแถวบอกว่าเหลือกี่ชิ้น', async () => {
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <PosHarness />
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByPlaceholderText(/ค้นหาของแถม/), { target: { value: 'iPhone' } });

    expect(
      await screen.findByRole('button', { name: /ฟิล์มกระจก iPhone 15.*เหลือ 5 ชิ้น/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /เคสใส iPhone 15.*เหลือ 2 ชิ้น/ }),
    ).toBeInTheDocument();
    expect(apiGet).toHaveBeenCalledWith('/products', {
      params: {
        search: 'iPhone',
        status: 'IN_STOCK',
        category: 'ACCESSORY',
        limit: '10',
        branchId: 'br-1',
        compatibleWithProductId: 'phone-15',
        groupCompatible: 'true',
      },
    });
  });

  it('กดแถวแล้วระบบหยิบชิ้นถัดไปของแบบนั้นให้ (ไม่ซ้ำชิ้นที่เลือกไว้แล้ว)', async () => {
    const onAdd = vi.fn();
    const alreadyGiven = { ...FILM_KIND };
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <PosHarness initial={[alreadyGiven]} onAdd={onAdd} />
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByPlaceholderText(/ค้นหาของแถม/), { target: { value: 'ฟิล์ม' } });

    fireEvent.click(
      await screen.findByRole('button', { name: /ฟิล์มกระจก iPhone 15.*เหลือ 4 ชิ้น/ }),
    );
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAdd.mock.calls[0][0]).toMatchObject({
      id: 'film-u1',
      name: FILM_KIND.name,
      imeiSerial: null,
    });
  });
});

describe('BundleSearch — หน้าสัญญา (ไม่ส่งเครื่องหลัก) ค้นทีละชิ้นเหมือนเดิม', () => {
  beforeEach(() => {
    apiGet.mockReset();
    apiGet.mockResolvedValue({ data: { data: [CASE] } });
  });

  it('คำขอไม่มี groupCompatible และแถวผลค้นหาแสดงยี่ห้อ/รุ่น · พร้อมขาย', async () => {
    renderHarness('br-9');
    fireEvent.change(screen.getByPlaceholderText(/ค้นหาของแถม/), { target: { value: 'เคส' } });

    expect(await screen.findByText('Generic เคสใส · พร้อมขาย')).toBeInTheDocument();
    expect(screen.queryByText(/เหลือ \d+ ชิ้น/)).not.toBeInTheDocument();
    const params = apiGet.mock.calls[0][1].params;
    expect(params).not.toHaveProperty('groupCompatible');
    expect(params).not.toHaveProperty('compatibleWithProductId');
  });
});

describe('BundleSearch — หัวการ์ดและแถวที่เลือกแล้ว', () => {
  const GIVEN: BundleProduct = { ...CASE, imeiSerial: 'SN-77' };
  function renderCard(props: { title?: string; compactSelected?: boolean }) {
    return render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <BundleSearch
          bundleSearch=""
          setBundleSearch={() => {}}
          bundleProducts={[GIVEN]}
          excludeIds={[GIVEN.id]}
          onAddBundle={() => {}}
          onRemoveBundle={() => {}}
          {...props}
        />
      </QueryClientProvider>,
    );
  }

  it('ไม่ส่ง title = หัวการ์ดเดิม "ของแถม / อุปกรณ์เสริม"', () => {
    renderCard({});
    expect(screen.getByText('ของแถม / อุปกรณ์เสริม')).toBeInTheDocument();
  });

  it('ส่ง title = ใช้เป็นหัวการ์ด', () => {
    renderCard({ title: '2. ของแถม (ไม่บังคับ)' });
    expect(screen.getByText('2. ของแถม (ไม่บังคับ)')).toBeInTheDocument();
    expect(screen.queryByText('ของแถม / อุปกรณ์เสริม')).not.toBeInTheDocument();
  });

  it('ไม่ส่ง compactSelected = แถวที่เลือกแล้วมีบรรทัด "อุปกรณ์เสริม · …" เหมือนเดิม', () => {
    renderCard({});
    expect(screen.getByText(/อุปกรณ์เสริม · Generic เคสใส/)).toBeInTheDocument();
    expect(screen.getByText(/SN-77/)).toBeInTheDocument();
  });

  it('compactSelected = แถวที่เลือกแล้วเหลือแค่ "{ชื่อ} · 0 บาท" + ปุ่มนำออก ไม่มีรหัสชิ้น', () => {
    renderCard({ compactSelected: true });
    expect(screen.getByText(/เคสใส iPhone 15/)).toBeInTheDocument();
    expect(screen.getByText('· 0 บาท')).toBeInTheDocument();
    expect(screen.queryByText(/อุปกรณ์เสริม · Generic/)).not.toBeInTheDocument();
    expect(screen.queryByText(/SN-77/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'นำออก' })).toBeInTheDocument();
  });
});

describe('BundleSearch — ป้ายช่องค้นหา', () => {
  it('ใช้ป้ายแบบ A (formLabelClass) เท่ากับ FormLabel ของขั้นเงื่อนไขสัญญา', () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <BundleSearch
          bundleSearch=""
          setBundleSearch={() => {}}
          bundleProducts={[]}
          excludeIds={[]}
          onAddBundle={() => {}}
          onRemoveBundle={() => {}}
          searchLabel="ค้นหาของแถมเพิ่ม (เฉพาะอุปกรณ์เสริมของสาขานี้)"
        />
      </QueryClientProvider>,
    );
    const input = screen.getByLabelText('ค้นหาของแถมเพิ่ม (เฉพาะอุปกรณ์เสริมของสาขานี้)');
    expect(document.querySelector(`label[for="${input.id}"]`)?.className).toBe(formLabelClass);
  });
});
