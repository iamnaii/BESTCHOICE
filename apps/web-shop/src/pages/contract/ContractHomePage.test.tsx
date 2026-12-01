import type { ReactNode } from 'react';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONTRACT_ID,
  NOW,
  SALE_ID,
  TRACKING_ID,
  contract,
  contractsResponse,
  profileView,
  purchase,
} from '@/test/portal-fixtures';
import { renderPortal, routeGet, routePost } from '@/test/portal-test-utils';
import ContractHomePage from './ContractHomePage';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { get, post } }));
vi.mock('@/components/layout/ShopLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const location = () => screen.getByLabelText('ที่อยู่ปัจจุบัน').textContent;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  get.mockReset();
  post.mockReset();
});

describe('หน้า /contract — มีสัญญา (กระดาน 4)', () => {
  it('ข้อความและตัวเลขตาม mockup', async () => {
    routeGet(get, { contracts: contractsResponse() });
    renderPortal(<ContractHomePage />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'สวัสดี คุณสมหญิง' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ข้อมูลของฉัน' })).toHaveAttribute(
      'href',
      '/contract/profile',
    );
    for (const text of [
      'iPhone 15 128GB',
      'สัญญา BCP2610-00123 · ผ่อน 12 งวด',
      'งวดถัดไป · งวดที่ 5 จาก 12',
      '1,515.83 บาท',
      'ครบกำหนด 15 ธ.ค. 2569 · อีก 15 วัน',
      'ชำระแล้ว 4 จาก 12 งวด',
      'ตารางชำระเงิน',
      'งวดที่ 3 · 15 ต.ค. 2569',
      'งวดที่ 6 · 15 ม.ค. 2570',
      '1,515.83 · งวดถัดไป',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    // ป้ายสถานะ + ขั้นในแถบสถานะใช้คำเดียวกัน
    expect(screen.getAllByText('กำลังผ่อน').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('ชำระแล้ว')).toHaveLength(2);
    expect(screen.getByRole('link', { name: /ประกันเครื่อง/ })).toHaveTextContent(
      'อยู่ในประกันศูนย์ · ถึง 9 ส.ค. 2570',
    );
    expect(screen.getByRole('link', { name: 'ประวัติชำระเงิน' })).toHaveAttribute(
      'href',
      '/contract/history',
    );
    expect(screen.getByRole('link', { name: 'ใบเสร็จของฉัน' })).toHaveAttribute(
      'href',
      '/contract/receipts',
    );
    const pdf = screen.getByRole('link', { name: 'สัญญา (PDF)' });
    expect(pdf).toHaveAttribute('href', `/api/shop/account/contracts/${CONTRACT_ID}/document`);
    expect(pdf).toHaveAttribute('target', '_blank');
    expect(screen.getByText(/สอบถามเรื่องค่างวด โทร/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '063-134-6356' })).toHaveAttribute(
      'href',
      'tel:0631346356',
    );
  });

  it('ปุ่มชำระค่างวด/ปิดยอดส่ง contractId ทาง router state (ไม่อยู่ใน URL)', async () => {
    const user = userEvent.setup();
    routeGet(get, { contracts: contractsResponse() });
    renderPortal(<ContractHomePage />);
    await user.click(await screen.findByRole('link', { name: 'ชำระค่างวดตอนนี้' }));
    expect(location()).toBe(`/contract/pay|{"contractId":"${CONTRACT_ID}"}`);
  });

  it('ปิดยอดก่อนกำหนด', async () => {
    const user = userEvent.setup();
    routeGet(get, { contracts: contractsResponse() });
    renderPortal(<ContractHomePage />);
    await user.click(await screen.findByRole('link', { name: 'ปิดยอดก่อนกำหนด · ลดดอกเบี้ย' }));
    expect(location()).toBe(`/contract/early-payoff|{"contractId":"${CONTRACT_ID}"}`);
  });

  it('"ดูทั้ง 12 งวด" แสดงครบ แล้ว "ย่อตาราง" กลับ', async () => {
    const user = userEvent.setup();
    routeGet(get, { contracts: contractsResponse() });
    renderPortal(<ContractHomePage />);
    const more = await screen.findByRole('button', { name: 'ดูทั้ง 12 งวด' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await user.click(more);
    expect(screen.getByText('งวดที่ 12 · 15 ก.ค. 2570')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ย่อตาราง' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('สัญญาสถานะอื่น (เช่นบอกเลิกแล้ว) = ไม่มีปุ่มชำระ ไม่มีกล่องงวดถัดไป', async () => {
    routeGet(get, {
      contracts: contractsResponse({ contracts: [contract({ status: 'TERMINATED' })] }),
    });
    renderPortal(<ContractHomePage />);
    expect(await screen.findByText('สิ้นสุดสัญญา')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'ชำระค่างวดตอนนี้' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /ปิดยอดก่อนกำหนด/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/งวดถัดไป ·/)).not.toBeInTheDocument();
  });

  it('ผ่อนครบ = ข้อความกรรมสิทธิ์ ไม่มีปุ่มชำระ', async () => {
    const done = contract(
      {
        status: 'COMPLETED',
        journey: {
          ...contract().journey,
          finishKind: 'COMPLETED',
          finishedAt: '2027-07-15T04:00:00Z',
          remainingInstallments: 0,
        },
      },
      12,
    );
    routeGet(get, { contracts: contractsResponse({ contracts: [done] }) });
    renderPortal(<ContractHomePage />);
    expect(
      await screen.findByText('ผ่อนครบ 12 งวดแล้ว · เครื่องเป็นกรรมสิทธิ์ของคุณ'),
    ).toBeInTheDocument();
    expect(screen.getByText('ผ่อนครบแล้ว')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'ชำระค่างวดตอนนี้' })).not.toBeInTheDocument();
  });

  it('หลายสัญญา = เลือกสัญญาได้', async () => {
    const user = userEvent.setup();
    const second = contract({
      id: 'c-2',
      contractNumber: 'BCP2611-00001',
      product: 'iPhone 16 256GB',
    });
    routeGet(get, { contracts: contractsResponse({ contracts: [contract(), second] }) });
    renderPortal(<ContractHomePage />);
    await user.selectOptions(await screen.findByLabelText('เลือกสัญญา'), '1');
    expect(screen.getByRole('heading', { level: 2, name: 'iPhone 16 256GB' })).toBeInTheDocument();
  });

  it('กลับจาก PaySolutions ด้วย ?ref=<UUID> = ไปหน้าผลชำระ (ref ออกจาก URL) · ref เพี้ยน = ไม่สนใจ', async () => {
    routeGet(get, { contracts: contractsResponse() });
    renderPortal(<ContractHomePage />, {
      entry: `/contract?ref=${TRACKING_ID}`,
      route: '/contract',
    });
    await waitFor(() => expect(location()).toBe(`/contract/pay|{"trackingId":"${TRACKING_ID}"}`));
  });

  it('ref ที่ไม่ใช่ UUID = แสดงหน้าสัญญาตามปกติ', async () => {
    routeGet(get, { contracts: contractsResponse() });
    renderPortal(<ContractHomePage />, { entry: '/contract?ref=PS2611301452', route: '/contract' });
    expect(await screen.findByText('สวัสดี คุณสมหญิง')).toBeInTheDocument();
  });
});

describe('หน้า /contract — ซื้อเงินสด ไม่มีสัญญา (กระดาน 5)', () => {
  it('เครื่องของฉัน + ช่วยเหลือเรื่องเครื่อง (095) + ชวนผ่อน', async () => {
    routeGet(get, {
      contracts: contractsResponse({
        customer: { name: 'วีระ ทดสอบ' },
        contracts: [],
        purchases: [purchase()],
      }),
    });
    renderPortal(<ContractHomePage />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'เครื่องของฉัน' }),
    ).toBeInTheDocument();
    expect(screen.getByText('สวัสดี คุณวีระ')).toBeInTheDocument();
    expect(screen.getByText('iPhone 13 128GB')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ใบเสร็จ' })).toHaveAttribute(
      'href',
      `/api/shop/account/sales/${SALE_ID}/receipt`,
    );
    expect(screen.getByRole('link', { name: '@bestchoice' })).toHaveAttribute(
      'href',
      'https://line.me/R/ti/p/@bestchoice',
    );
    expect(screen.getByRole('link', { name: '095-567-8887' })).toHaveAttribute(
      'href',
      'tel:+66955678887',
    );
    expect(screen.getByRole('link', { name: 'เช็คยอดผ่อนทันที' })).toHaveAttribute(
      'href',
      '/how-it-works',
    );
  });
});

describe('หน้า /contract — ไม่พบอะไรเลย (กระดาน 6)', () => {
  it('ข้อความ + เบอร์ที่ยืนยัน + ออกจากระบบแล้วลองเบอร์อื่น', async () => {
    const user = userEvent.setup();
    routeGet(get, {
      contracts: contractsResponse({ contracts: [], purchases: [] }),
      profile: profileView,
    });
    routePost(post, { logout: { success: true } });
    renderPortal(<ContractHomePage />);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'ยังไม่พบสัญญาหรือเครื่องที่ซื้อกับเรา',
      }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(
        'เบอร์ 081-XXX-5678 อาจไม่ใช่เบอร์ที่ให้ไว้ตอนซื้อ หรือร้านยังไม่ได้บันทึกการซื้อของคุณ',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/081-234-5678/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ติดต่อร้าน' })).toHaveAttribute('href', '/contact');
    const notBought = screen.getByText('ยังไม่เคยซื้อกับเรา?').closest('p') as HTMLElement;
    expect(within(notBought).getByRole('link', { name: 'เช็คยอดผ่อนทันที' })).toHaveAttribute(
      'href',
      '/how-it-works',
    );
    await user.click(screen.getByRole('button', { name: 'ออกจากระบบแล้วลองเบอร์อื่น' }));
    await waitFor(() => expect(location()).toBe('/contract/verify|null'));
    expect(post).toHaveBeenCalledWith('/api/shop/account/logout', {});
  });

  it('กด "ออกจากระบบแล้วลองเบอร์อื่น" สองครั้งใน act เดียว = ออกจากระบบครั้งเดียว', async () => {
    routeGet(get, {
      contracts: contractsResponse({ contracts: [], purchases: [] }),
      profile: profileView,
    });
    post.mockImplementation(() => new Promise(() => {}));
    renderPortal(<ContractHomePage />);
    const button = await screen.findByRole('button', { name: 'ออกจากระบบแล้วลองเบอร์อื่น' });
    await act(async () => {
      button.click();
      button.click();
    });
    expect(post).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'ออกจากระบบแล้วลองเบอร์อื่น' })).toBeDisabled(),
    );
  });
});
