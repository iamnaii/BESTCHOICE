import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { PlanTiles, showsRate2Tile } from './PlanTiles';
import { ProductCard, type ProductGroup } from './ProductCard';

const rate1 = { down: 4485, monthly: 2890, months: 12 };

describe('showsRate2Tile', () => {
  it('ขึ้นเมื่อเรท 2 ใช้เงินดาวน์น้อยกว่าเรท 1 หรือไม่มีเรท 1', () => {
    expect(showsRate2Tile(rate1, { down: 0, monthly: 4061, months: 15 })).toBe(true);
    expect(showsRate2Tile(rate1, { down: 1000, monthly: 3450, months: 15 })).toBe(true);
    expect(showsRate2Tile(null, { down: 5900, monthly: 4821, months: 15 })).toBe(true);
  });
  it('ไม่ขึ้นเมื่อดาวน์เท่ากันหรือมากกว่า หรือไม่มีแผนเรท 2', () => {
    expect(showsRate2Tile(rate1, { down: 4485, monthly: 2500, months: 15 })).toBe(false);
    expect(showsRate2Tile(rate1, { down: 5900, monthly: 2500, months: 15 })).toBe(false);
    expect(showsRate2Tile(rate1, null)).toBe(false);
  });
});

describe('PlanTiles', () => {
  it('เรท 1 + ฟรีดาวน์: สองกล่อง ดาวน์เป็นบาท บรรทัดค่างวดรูป "ผ่อน ฿X × N งวด"', () => {
    const { container } = render(
      <PlanTiles rate1={rate1} rate2={{ down: 0, monthly: 4061, months: 15 }} />,
    );
    expect(screen.getByText('฿4,485')).toBeInTheDocument();
    expect(screen.getByText('ฟรีดาวน์')).toBeInTheDocument();
    const lines = Array.from(container.querySelectorAll('[data-plan-line]')).map((el) =>
      el.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(lines).toEqual(['ผ่อน ฿2,890 × 12 งวด', 'ผ่อน ฿4,061 × 15 งวด']);
    for (const el of container.querySelectorAll('[data-plan-line]')) {
      expect(el.className).toContain('whitespace-nowrap');
    }
    expect(container.textContent).not.toContain('%');
    // สองกล่องพร้อมกัน = มีชื่อกำกับ "เรท 1" / "เรท 2" (เจ้าของ 2026-11-27 ส่วน B2)
    expect(screen.getByText('เรท 1')).toBeInTheDocument();
    expect(screen.getByText('เรท 2')).toBeInTheDocument();
  });

  it('เรท 2 ดาวน์น้อยกว่าแต่ไม่ถึง 0: กล่องล่างเขียนดาวน์เป็นบาท ไม่ใช่ "ฟรีดาวน์"', () => {
    const { container } = render(
      <PlanTiles rate1={rate1} rate2={{ down: 1000, monthly: 3450, months: 15 }} />,
    );
    expect(screen.getByText('฿1,000')).toBeInTheDocument();
    expect(screen.queryByText('ฟรีดาวน์')).not.toBeInTheDocument();
    expect(container.querySelector('[data-plan="rate2"]')).not.toBeNull();
    expect(container.querySelector('[data-plan="free-down"]')).toBeNull();
  });

  it('เรท 2 ดาวน์ไม่น้อยกว่า: กล่องเดียว', () => {
    const { container } = render(
      <PlanTiles rate1={rate1} rate2={{ down: 5900, monthly: 2500, months: 15 }} />,
    );
    expect(container.querySelectorAll('[data-plan]')).toHaveLength(1);
    // กล่องเดียว = ไม่มีชื่อเรทกำกับ
    expect(container.textContent).not.toContain('เรท');
  });

  it('freeDownOnly: ไม่มีกล่องเรท 1 เหลือกล่องฟรีดาวน์กล่องเดียว', () => {
    const { container } = render(
      <PlanTiles rate1={rate1} rate2={{ down: 0, monthly: 4061, months: 15 }} freeDownOnly />,
    );
    expect(screen.queryByText('฿4,485')).not.toBeInTheDocument();
    expect(container.querySelectorAll('[data-plan]')).toHaveLength(1);
    expect(screen.getByText('ฟรีดาวน์')).toBeInTheDocument();
  });

  it('หัวข้อ "ฟรีดาวน์" ใช้ leading-snug (ตัวอักษรไทย) ไม่ใช่ leading-tight', () => {
    render(<PlanTiles rate1={rate1} rate2={{ down: 0, monthly: 4061, months: 15 }} />);
    const head = screen.getByText('ฟรีดาวน์');
    expect(head.className).toContain('leading-snug');
    expect(head.className).not.toContain('leading-tight');
  });

  it('ไม่มีทั้งสองแผน: "สอบถามค่างวด"', () => {
    render(<PlanTiles rate1={null} rate2={null} />);
    expect(screen.getByText('สอบถามค่างวด')).toBeInTheDocument();
  });
});

describe('ProductCard โหมดผ่อน', () => {
  const unit: ProductGroup = {
    id: 'u1',
    kind: 'UNIT',
    brand: 'Apple',
    model: 'iPhone 16 Pro Max',
    storage: '256GB',
    condition: 'USED',
    minPrice: 29900,
    stockCount: 1,
    monthlyPaymentFrom: 2890,
    downAmount: 4485,
    installmentMonths: 12,
    rate2: { down: 0, monthly: 4061, months: 15 },
    stock: { display: 'พร้อมขาย', tone: 'normal' },
    images: [],
    tags: [],
  };
  const show = (props: Partial<Parameters<typeof ProductCard>[0]> = {}) =>
    render(
      <MemoryRouter>
        <ProductCard product={unit} priceMode="installment" {...props} />
      </MemoryRouter>,
    );

  it('แสดงสองกล่องจากข้อมูลของ API', () => {
    show();
    expect(screen.getByText('฿4,485')).toBeInTheDocument();
    expect(screen.getByText('ฟรีดาวน์')).toBeInTheDocument();
  });

  it('API รุ่นเก่าไม่มี rate2 → กล่องเดียว ไม่พัง', () => {
    show({ product: { ...unit, rate2: undefined } });
    expect(screen.getByText('฿4,485')).toBeInTheDocument();
    expect(screen.queryByText('ฟรีดาวน์')).not.toBeInTheDocument();
  });

  it('โหมดซื้อสดไม่มีกล่องผ่อน', () => {
    show({ priceMode: 'cash' });
    expect(screen.queryByText('ฟรีดาวน์')).not.toBeInTheDocument();
    expect(screen.getByText('฿29,900')).toBeInTheDocument();
  });
});

describe('บรรทัดค่างวดไม่มีจำนวนงวด / การ์ดฟรีดาวน์อย่างเดียว', () => {
  it('months เป็น null → "ผ่อน ฿X ต่อเดือน" (ไม่มี × N งวด)', () => {
    const { container } = render(
      <PlanTiles rate1={{ down: 4485, monthly: 2890, months: null }} rate2={null} />,
    );
    const lines = Array.from(container.querySelectorAll('[data-plan-line]')).map((el) =>
      el.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(lines).toEqual(['ผ่อน ฿2,890 ต่อเดือน']);
    expect(container.textContent).not.toContain('งวด');
  });

  it('ProductCard freeDownOnly: เครื่องที่มีทั้งสองแผน แสดงเฉพาะกล่องฟรีดาวน์', () => {
    const both: ProductGroup = {
      id: 'u1',
      kind: 'UNIT',
      brand: 'Apple',
      model: 'iPhone 16 Pro Max',
      storage: '256GB',
      condition: 'USED',
      minPrice: 29900,
      stockCount: 1,
      monthlyPaymentFrom: 2890,
      downAmount: 4485,
      installmentMonths: 12,
      rate2: { down: 0, monthly: 4061, months: 15 },
      stock: { display: 'พร้อมขาย', tone: 'normal' },
      images: [],
      tags: [],
    };
    const { container } = render(
      <MemoryRouter>
        <ProductCard product={both} priceMode="installment" freeDownOnly />
      </MemoryRouter>,
    );
    expect(container.querySelectorAll('[data-plan]')).toHaveLength(1);
    expect(container.querySelector('[data-plan="free-down"]')).not.toBeNull();
    expect(container.querySelector('[data-plan="rate1"]')).toBeNull();
    expect(screen.queryByText('฿4,485')).not.toBeInTheDocument();
  });
});

describe('สถานะ ② — ลูกค้าพิมพ์เงินดาวน์ (สเปค 2026-11-30)', () => {
  it('showsRate2Tile(budgetMode): ขึ้นกล่องเรท 2 เสมอเมื่อคิดได้ แม้ดาวน์เท่าหรือมากกว่ากล่องบน', () => {
    expect(showsRate2Tile(rate1, { down: 4485, monthly: 2500, months: 15 }, true)).toBe(true);
    expect(showsRate2Tile(rate1, { down: 5900, monthly: 2500, months: 15 }, true)).toBe(true);
    expect(showsRate2Tile(rate1, null, true)).toBe(false);
  });

  it('สองกล่องมีชื่อเรท แม้ดาวน์เท่ากัน', () => {
    const { container } = render(
      <PlanTiles
        budgetMode
        rate1={{ down: 10000, monthly: 1600, months: 12 }}
        rate2={{ down: 10000, monthly: 1450, months: 15 }}
      />,
    );
    expect(container.querySelectorAll('[data-plan]')).toHaveLength(2);
    expect(screen.getByText('เรท 1')).toBeInTheDocument();
    expect(screen.getByText('เรท 2')).toBeInTheDocument();
    expect(screen.getAllByText('฿10,000')).toHaveLength(2);
  });

  it('ธงขั้นต่ำ → หัวกล่องเขียน "ดาวน์ขั้นต่ำ" เฉพาะกล่องนั้น (ตามธงจาก API ไม่ใช่การเทียบตัวเลข)', () => {
    const { container } = render(
      <PlanTiles
        budgetMode
        rate1={{ down: 3700, monthly: 2100, months: 12, atMinimum: true }}
        rate2={{ down: 2000, monthly: 1700, months: 15 }}
      />,
    );
    expect(container.querySelector('[data-plan="rate1"]')!.textContent).toContain('ดาวน์ขั้นต่ำ');
    expect(container.querySelector('[data-plan="rate2"]')!.textContent).not.toContain('ขั้นต่ำ');
  });

  it('ไม่มีธง → "ดาวน์" เหมือนเดิม แม้ตัวเลขเท่าขั้นต่ำ', () => {
    const { container } = render(<PlanTiles rate1={rate1} rate2={null} />);
    expect(container.textContent).not.toContain('ขั้นต่ำ');
    expect(container.textContent).toContain('ดาวน์');
  });
});

describe('ProductCard สถานะ ②', () => {
  const card: ProductGroup = {
    id: 'u2',
    kind: 'UNIT',
    brand: 'Apple',
    model: 'iPhone 16 Pro',
    storage: '256GB',
    condition: 'USED',
    minPrice: 25900,
    stockCount: 1,
    monthlyPaymentFrom: 2100,
    downAmount: 3700,
    downAtMinimum: true,
    installmentMonths: 12,
    rate2: { down: 2000, monthly: 1700, months: 15 },
    stock: { display: 'พร้อมขาย', tone: 'normal' },
    images: [],
    tags: [],
  };
  const showCard = (props: Partial<Parameters<typeof ProductCard>[0]> = {}) =>
    render(
      <MemoryRouter>
        <ProductCard product={card} priceMode="installment" down={2000} {...props} />
      </MemoryRouter>,
    );

  it('เรท 2 ถูกยกเป็นขั้นต่ำ (rate2.atMinimum) → กล่องเรท 2 ขึ้น "ดาวน์ขั้นต่ำ" + ฿2,000', () => {
    const { container } = showCard({
      down: 500,
      product: {
        ...card,
        downAtMinimum: true,
        rate2: { down: 2000, monthly: 1700, months: 15, atMinimum: true },
      },
    });
    const tile = container.querySelector('[data-plan="rate2"]')!;
    expect(tile.textContent).toContain('ดาวน์ขั้นต่ำ');
    expect(tile.textContent).toContain('฿2,000');
  });

  it('เรท 1 ยกขึ้นเป็นขั้นต่ำ + เรท 2 ที่เงินที่ใส่ → สองกล่อง ป้ายขั้นต่ำที่กล่องบน', () => {
    const { container } = showCard();
    expect(container.querySelector('[data-plan="rate1"]')!.textContent).toContain('ดาวน์ขั้นต่ำ');
    expect(container.querySelector('[data-plan="rate2"]')!.textContent).toContain('฿2,000');
  });

  it('ดาวน์เรท 2 มากกว่ากล่องบน → ยังสองกล่องในสถานะ ②', () => {
    const { container } = showCard({
      down: 10000,
      product: {
        ...card,
        downAmount: 10000,
        downAtMinimum: undefined,
        rate2: { down: 10500, monthly: 1450, months: 15 },
      },
    });
    expect(container.querySelectorAll('[data-plan]')).toHaveLength(2);
    expect(container.querySelector('[data-plan="rate2"]')!.textContent).toContain('฿10,500');
  });

  // ป้าย "ดาวน์ขั้นต่ำ" มาจากธงของ API เท่านั้น — กรณีที่ตัวเลขกับธงไม่ตรงกัน (สเปค 2026-11-30 หัวข้อ 4)
  it('เรท 2: เงิน 2,050 ได้ดาวน์ 2,100 (ปัดขึ้นหลักร้อย) ไม่มีธง → "ดาวน์" ไม่ใช่ "ดาวน์ขั้นต่ำ"', () => {
    const { container } = showCard({
      down: 2050,
      product: { ...card, rate2: { down: 2100, monthly: 1690, months: 15 } },
    });
    const tile = container.querySelector('[data-plan="rate2"]')!;
    expect(tile.textContent).toContain('฿2,100');
    expect(tile.textContent).toContain('ดาวน์');
    expect(tile.textContent).not.toContain('ขั้นต่ำ');
  });

  it('เรท 1: เงิน 2,000 แต่ดาวน์ 3,700 ไม่มีธง downAtMinimum → ไม่มี "ขั้นต่ำ"', () => {
    const { container } = showCard({
      down: 2000,
      product: { ...card, downAmount: 3700, downAtMinimum: undefined },
    });
    const tile = container.querySelector('[data-plan="rate1"]')!;
    expect(tile.textContent).toContain('฿3,700');
    expect(tile.textContent).not.toContain('ขั้นต่ำ');
  });

  it('ไม่ได้พิมพ์เงินดาวน์ → กติกาเดิม (ดาวน์เรท 2 ไม่น้อยกว่า = กล่องเดียว)', () => {
    const { container } = showCard({
      down: null,
      product: {
        ...card,
        downAmount: 3700,
        downAtMinimum: undefined,
        rate2: { down: 4200, monthly: 1900, months: 15 },
      },
    });
    expect(container.querySelectorAll('[data-plan]')).toHaveLength(1);
  });
});
