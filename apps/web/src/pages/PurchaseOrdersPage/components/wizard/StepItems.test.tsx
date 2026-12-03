import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { pickComboOption } from '@/test/combobox';
import { StepItems } from './StepItems';
import type { ItemForm } from '../../types';

// cmdk calls scrollIntoView on list items; jsdom doesn't implement it
if (typeof Element !== 'undefined' && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}

const blank: ItemForm = {
  brand: '', category: '', model: '', color: '', storage: '', quantity: '1', unitPrice: '',
  accessoryType: '', accessoryBrand: '',
};
const iphone16pro: ItemForm = { ...blank, brand: 'Apple', model: 'iPhone 16 Pro', category: 'PHONE_NEW' };
const caseItem: ItemForm = { ...blank, brand: 'Apple', category: 'ACCESSORY', accessoryType: 'เคส' };
const charger: ItemForm = { ...blank, brand: 'Apple', category: 'ACCESSORY', accessoryType: 'ชุดชาร์จ' };
const film: ItemForm = { ...blank, brand: 'Apple', category: 'ACCESSORY', accessoryType: 'ฟิล์ม', accessoryBrand: 'Hoco', model: 'iPhone 16 Pro, iPhone 17 Pro' };
const earphone: ItemForm = { ...blank, category: 'ACCESSORY', accessoryType: 'หูฟัง', accessoryBrand: 'Apple' };
const other: ItemForm = { ...blank, category: 'ACCESSORY', accessoryType: 'อื่นๆ' };
const existing: ItemForm = {
  ...blank, category: 'ACCESSORY', accessoryType: 'F1601', accessoryBrand: 'iStar', model: 'ฟิล์มกระจก iPhone 16 - iStar',
  unitPrice: '35', sourceName: 'ฟิล์มกระจก iPhone 16 - iStar', sourceCode: 'F1601', sourceInStock: 13,
};
const skuF1601 = { code: 'F1601', name: 'ฟิล์มกระจก iPhone 16 - iStar', accessoryType: 'F1601', accessoryBrand: 'iStar', model: 'ฟิล์มกระจก iPhone 16 - iStar', inStock: 13, lastCost: 35 };

function renderStep(items: ItemForm[], overrides: Partial<Parameters<typeof StepItems>[0]> = {}) {
  const props = {
    items,
    updateItem: vi.fn(),
    toggleModel: vi.fn(),
    removeItem: vi.fn(),
    duplicateItem: vi.fn(),
    addCatalogItem: vi.fn(),
    addAccessoryItem: vi.fn(),
    addExistingAccessoryItem: vi.fn(),
    searchAccessorySkus: vi.fn().mockResolvedValue([skuF1601]),
    subtotal: 0,
    ...overrides,
  };
  render(<StepItems {...props} />);
  return props;
}

/** Table row for line n — every line is one <tr> so the columns line up across rows. */
const row = (n: number) => within(screen.getByRole('row', { name: new RegExp(`^รายการ #${n}`) }));

describe('StepItems — picker (search first)', () => {
  it('empty state shows the search box and one-click latest models', () => {
    const p = renderStep([]);
    expect(screen.getByRole('combobox', { name: 'ค้นหารุ่น' })).toBeInTheDocument();
    expect(screen.getByText('ยังไม่มีรายการ')).toBeInTheDocument();
    const latest = within(screen.getByRole('group', { name: 'รุ่นล่าสุด' }));
    fireEvent.click(latest.getByRole('button', { name: 'iPhone 17 Pro Max' }));
    expect(p.addCatalogItem).toHaveBeenCalledWith(expect.objectContaining({ name: 'iPhone 17 Pro Max', brand: 'Apple' }), 'PHONE_NEW');
  });

  it('mode chips are โทรศัพท์ / แท็บเล็ต / อุปกรณ์เสริม — new vs used is chosen per row, not here', () => {
    renderStep([]);
    const radios = within(screen.getByRole('radiogroup', { name: 'ประเภทสินค้า' })).getAllByRole('radio');
    expect(radios.map((r) => r.textContent)).toEqual(['โทรศัพท์', 'แท็บเล็ต', 'อุปกรณ์เสริม']);
  });

  it('typing filters the catalog and picking a result adds it as a new phone', () => {
    const p = renderStep([]);
    const input = screen.getByRole('combobox', { name: 'ค้นหารุ่น' });
    fireEvent.change(input, { target: { value: '16 pro' } });
    expect(screen.getByRole('option', { name: 'iPhone 16 Pro' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'iPhone 16 Pro Max' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'iPhone 15 Pro' })).toBeNull();
    fireEvent.click(screen.getByRole('option', { name: 'iPhone 16 Pro' }));
    expect(p.addCatalogItem).toHaveBeenCalledWith(expect.objectContaining({ name: 'iPhone 16 Pro' }), 'PHONE_NEW');
    expect(input).toHaveValue(''); // cleared so the next model can be typed straight away
  });

  it('tablet mode searches tablets only', () => {
    renderStep([]);
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'ประเภทสินค้า' })).getByRole('radio', { name: 'แท็บเล็ต' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'ค้นหารุ่น' }), { target: { value: 'air' } });
    expect(screen.queryByRole('option', { name: 'iPhone Air' })).toBeNull();
    expect(screen.getByRole('option', { name: 'iPad Air 11" (M3)' })).toBeInTheDocument();
  });

  it('accessory mode offers accessory types instead of models', () => {
    const p = renderStep([]);
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'ประเภทสินค้า' })).getByRole('radio', { name: 'อุปกรณ์เสริม' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'ประเภทอุปกรณ์' })).getByRole('button', { name: 'เคส' }));
    expect(p.addAccessoryItem).toHaveBeenCalledWith('เคส');
  });

  it('accessory mode: searching existing products by name/code and picking one re-orders it', async () => {
    const p = renderStep([]);
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'ประเภทสินค้า' })).getByRole('radio', { name: 'อุปกรณ์เสริม' }));
    const input = screen.getByRole('combobox', { name: 'ค้นหาสินค้าเดิม' });
    fireEvent.change(input, { target: { value: '16' } });
    const opt = await screen.findByRole('option', { name: 'ฟิล์มกระจก iPhone 16 - iStar' });
    expect(p.searchAccessorySkus).toHaveBeenCalledWith('16');
    expect(opt).toHaveTextContent('F1601');
    expect(opt).toHaveTextContent('คงเหลือ 13');
    fireEvent.click(opt);
    expect(p.addExistingAccessoryItem).toHaveBeenCalledWith(skuF1601);
    expect(input).toHaveValue('');
  });
});

describe('StepItems — when the results list opens (owner feedback 2026-09-06)', () => {
  const search = () => screen.getByRole('combobox', { name: 'ค้นหารุ่น' });

  it('latest chip adds the row without opening the results list', () => {
    const p = renderStep([]);
    fireEvent.click(within(screen.getByRole('group', { name: 'รุ่นล่าสุด' })).getByRole('button', { name: 'iPhone 17 Pro' }));
    expect(p.addCatalogItem).toHaveBeenCalledWith(expect.objectContaining({ name: 'iPhone 17 Pro' }), 'PHONE_NEW');
    expect(screen.queryByRole('option')).toBeNull();
    expect(search()).not.toHaveFocus();
  });

  it('after a latest-chip add, focus moves to the new row’s storage select', () => {
    const props = {
      items: [iphone16pro], updateItem: vi.fn(), toggleModel: vi.fn(), removeItem: vi.fn(), duplicateItem: vi.fn(),
      addCatalogItem: vi.fn(), addAccessoryItem: vi.fn(), addExistingAccessoryItem: vi.fn(),
      searchAccessorySkus: vi.fn().mockResolvedValue([]), subtotal: 0,
    };
    const { rerender } = render(<StepItems {...props} />);
    fireEvent.click(within(screen.getByRole('group', { name: 'รุ่นล่าสุด' })).getByRole('button', { name: 'iPhone 17 Pro' }));
    // the parent appends the row on the next render
    const added: ItemForm = { ...blank, brand: 'Apple', model: 'iPhone 17 Pro', category: 'PHONE_NEW' };
    rerender(<StepItems {...props} items={[iphone16pro, added]} />);
    expect(row(2).getByRole('combobox', { name: 'ความจุ' })).toHaveFocus();
  });

  it('focus alone keeps the list closed; click, typing or ArrowDown opens it', () => {
    renderStep([]);
    fireEvent.focus(search());
    expect(screen.queryByRole('option')).toBeNull();
    fireEvent.click(search());
    expect(screen.queryAllByRole('option').length).toBeGreaterThan(0);
    fireEvent.keyDown(search(), { key: 'Escape' });
    expect(screen.queryByRole('option')).toBeNull();
    fireEvent.keyDown(search(), { key: 'ArrowDown' });
    expect(screen.queryAllByRole('option').length).toBeGreaterThan(0);
  });

  it('picking from the list keeps focus in the search box with the list closed', () => {
    renderStep([]);
    fireEvent.change(search(), { target: { value: '16 pro' } });
    fireEvent.click(screen.getByRole('option', { name: 'iPhone 16 Pro' }));
    expect(search()).toHaveFocus();
    expect(search()).toHaveValue('');
    expect(screen.queryByRole('option')).toBeNull();
  });
});

describe('StepItems — table layout', () => {
  it('renders one column header per field so every row lines up', () => {
    renderStep([iphone16pro]);
    for (const h of ['รุ่น', 'สภาพ', 'ความจุ', 'สี', 'จำนวน', 'ราคา/ชิ้น', 'รวม']) {
      expect(screen.getByRole('columnheader', { name: h })).toBeInTheDocument();
    }
  });
});

describe('StepItems — device row', () => {
  it('storage and colour selects list the catalog options and report picks', () => {
    const p = renderStep([iphone16pro]);
    const r = row(1);
    expect(r.getByText('iPhone 16 Pro')).toBeInTheDocument();
    const storage = r.getByRole('combobox', { name: 'ความจุ' });
    expect(within(storage).getAllByRole('option').map((o) => o.textContent)).toEqual(['— ความจุ —', '128GB', '256GB', '512GB', '1TB']);
    fireEvent.change(storage, { target: { value: '256GB' } });
    expect(p.updateItem).toHaveBeenCalledWith(0, 'storage', '256GB');
    const colour = r.getByRole('combobox', { name: 'สี' });
    // ข้อความที่แสดง "English (ไทย)" — ค่าที่ส่งกลับยังเป็นชื่ออังกฤษ (เจ้าของ 3 ธ.ค. 2569)
    expect(within(colour).getByRole('option', { name: 'Black Titanium (สีไทเทเนียมดำ)' })).toHaveValue('Black Titanium');
    fireEvent.change(colour, { target: { value: 'Black Titanium' } });
    expect(p.updateItem).toHaveBeenCalledWith(0, 'color', 'Black Titanium');
  });

  it('shows the chosen storage as the select value', () => {
    renderStep([{ ...iphone16pro, storage: '512GB' }]);
    expect(row(1).getByRole('combobox', { name: 'ความจุ' })).toHaveValue('512GB');
  });

  it('สภาพ column is a ใหม่/มือสอง select that updates the category', () => {
    const p = renderStep([iphone16pro]);
    const cond = row(1).getByRole('combobox', { name: 'สภาพ' });
    expect(within(cond).getAllByRole('option').map((o) => o.textContent)).toEqual(['ใหม่', 'มือสอง']);
    expect(cond).toHaveValue('PHONE_NEW');
    fireEvent.change(cond, { target: { value: 'PHONE_USED' } });
    expect(p.updateItem).toHaveBeenCalledWith(0, 'category', 'PHONE_USED');
  });

  it('tablet rows show แท็บเล็ต in the สภาพ column instead of the select', () => {
    renderStep([{ ...blank, brand: 'Apple', model: 'iPad (10th gen)', category: 'TABLET' }]);
    const r = row(1);
    expect(r.queryByRole('combobox', { name: 'สภาพ' })).toBeNull();
    expect(r.getByText('แท็บเล็ต')).toBeInTheDocument();
  });

  it('quantity stepper: + increments, − is disabled at 1', () => {
    const p = renderStep([iphone16pro]);
    const r = row(1);
    expect(r.getByRole('button', { name: 'ลดจำนวน' })).toBeDisabled();
    fireEvent.click(r.getByRole('button', { name: 'เพิ่มจำนวน' }));
    expect(p.updateItem).toHaveBeenCalledWith(0, 'quantity', '2');
  });

  it('price input reports the unit price and the row shows its line total', () => {
    const p = renderStep([{ ...iphone16pro, quantity: '2', unitPrice: '42900' }]);
    const r = row(1);
    expect(r.getByText('85,800.00')).toBeInTheDocument();
    fireEvent.change(r.getByRole('spinbutton', { name: 'ราคาต่อชิ้น' }), { target: { value: '39900' } });
    expect(p.updateItem).toHaveBeenCalledWith(0, 'unitPrice', '39900');
  });

  it('duplicate and remove buttons call through with the row index', () => {
    const p = renderStep([iphone16pro, { ...iphone16pro, model: 'iPhone 16' }]);
    fireEvent.click(row(2).getByRole('button', { name: 'ทำซ้ำรายการ' }));
    expect(p.duplicateItem).toHaveBeenCalledWith(1);
    fireEvent.click(row(2).getByRole('button', { name: 'ลบรายการ' }));
    expect(p.removeItem).toHaveBeenCalledWith(1);
  });
});

describe('StepItems — custom labels (รับเข้าตรง reuses the step with cost-price wording)', () => {
  it('renders the given title and money column headers', () => {
    renderStep([], { labels: { title: 'รายการที่รับเข้า', hint: 'ทดสอบ', price: 'ราคาทุน/ชิ้น', total: 'รวมทุน' } });
    expect(screen.getByRole('heading', { name: 'รายการที่รับเข้า' })).toBeInTheDocument();
    expect(screen.getByText('ทดสอบ')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'ราคาทุน/ชิ้น' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'รวมทุน' })).toBeInTheDocument();
  });
});

describe('StepItems — accessory rows (one line each, type fixed from the chip)', () => {
  it('shows the type as text (no type select) with a brand input', () => {
    const p = renderStep([caseItem]);
    const r = row(1);
    expect(r.queryByRole('combobox', { name: 'ประเภทอุปกรณ์' })).toBeNull();
    expect(r.getByText('เคส')).toBeInTheDocument();
    fireEvent.change(r.getByRole('textbox', { name: 'ยี่ห้ออุปกรณ์' }), { target: { value: 'Spigen' } });
    expect(p.updateItem).toHaveBeenCalledWith(0, 'accessoryBrand', 'Spigen');
  });

  it('เคส: one compatible model from a searchable list', async () => {
    const user = userEvent.setup();
    const p = renderStep([caseItem]);
    expect(row(1).getByRole('combobox', { name: 'สำหรับรุ่น' })).toHaveTextContent('— เลือกรุ่น —');
    await pickComboOption(user, 'สำหรับรุ่น', 'iPhone 16 Pro', { search: '16 pro' });
    expect(p.updateItem).toHaveBeenCalledWith(0, 'model', 'iPhone 16 Pro');
    expect(p.updateItem).toHaveBeenCalledTimes(1);
  });

  it('เคส: "— เลือกรุ่น —" clears the model (it is optional); re-picking the current model changes nothing', async () => {
    const user = userEvent.setup();
    const p = renderStep([{ ...caseItem, model: 'iPhone 16 Pro' }]);
    expect(row(1).getByRole('combobox', { name: 'สำหรับรุ่น' })).toHaveTextContent('iPhone 16 Pro');
    await pickComboOption(user, 'สำหรับรุ่น', 'iPhone 16 Pro', { search: '16 pro' });
    expect(p.updateItem).not.toHaveBeenCalled();
    await pickComboOption(user, 'สำหรับรุ่น', '— เลือกรุ่น —');
    expect(p.updateItem).toHaveBeenCalledWith(0, 'model', '');
  });

  it('ฟิล์ม: one box listing the chosen models with a count, opening a multi-pick list', () => {
    const p = renderStep([film]);
    const btn = row(1).getByRole('button', { name: 'สำหรับรุ่น' });
    expect(btn).toHaveTextContent('iPhone 16 Pro, iPhone 17 Pro');
    expect(btn).toHaveTextContent('2');
    fireEvent.click(btn);
    fireEvent.click(screen.getByRole('option', { name: 'iPhone 17 Pro Max' }));
    expect(p.toggleModel).toHaveBeenCalledWith(0, 'iPhone 17 Pro Max');
  });

  it('ฟิล์ม: wheel and touchmove on the open list never reach the Drawer scroll lock (document)', () => {
    const onDocumentScroll = vi.fn();
    document.addEventListener('wheel', onDocumentScroll);
    document.addEventListener('touchmove', onDocumentScroll);
    try {
      renderStep([film]);
      fireEvent.click(row(1).getByRole('button', { name: 'สำหรับรุ่น' }));
      const option = screen.getByRole('option', { name: 'iPhone 17 Pro Max' });
      // true = nobody called preventDefault, so the browser scrolls the list.
      expect(fireEvent.wheel(option, { deltaY: 120 })).toBe(true);
      expect(fireEvent.touchMove(option)).toBe(true);
      expect(onDocumentScroll).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('wheel', onDocumentScroll);
      document.removeEventListener('touchmove', onDocumentScroll);
    }
  });

  it('ชุดชาร์จ: connector select', () => {
    const p = renderStep([charger]);
    fireEvent.change(row(1).getByRole('combobox', { name: 'หัวชาร์จ' }), { target: { value: 'Type-C' } });
    expect(p.updateItem).toHaveBeenCalledWith(0, 'model', 'Type-C');
  });

  it('หูฟัง / อื่นๆ: free-text model / detail', () => {
    const p = renderStep([earphone, other]);
    fireEvent.change(row(1).getByRole('textbox', { name: 'รุ่น' }), { target: { value: 'AirPods Pro 2' } });
    expect(p.updateItem).toHaveBeenCalledWith(0, 'model', 'AirPods Pro 2');
    fireEvent.change(row(2).getByRole('textbox', { name: 'รายละเอียด' }), { target: { value: 'สายชาร์จ 1 ม.' } });
    expect(p.updateItem).toHaveBeenCalledWith(1, 'model', 'สายชาร์จ 1 ม.');
  });

  it('re-ordered existing product: name + code read-only, stock caption, nothing else to pick', () => {
    const p = renderStep([existing]);
    const r = row(1);
    expect(r.getByText('ฟิล์มกระจก iPhone 16 - iStar')).toBeInTheDocument();
    expect(r.getByText(/สินค้าเดิม · iStar · คงเหลือ 13 ชิ้น/)).toBeInTheDocument();
    expect(r.getByLabelText('รหัสสินค้า')).toHaveValue('F1601');
    expect(r.getByLabelText('รหัสสินค้า')).toHaveAttribute('readonly');
    expect(r.queryByRole('textbox', { name: 'ยี่ห้ออุปกรณ์' })).toBeNull();
    expect(r.getByRole('spinbutton', { name: 'ราคาต่อชิ้น' })).toHaveValue('35');
    fireEvent.click(r.getByRole('button', { name: 'เพิ่มจำนวน' }));
    expect(p.updateItem).toHaveBeenCalledWith(0, 'quantity', '2');
  });
});

describe('StepItems — footer', () => {
  it('sums rows and pieces', () => {
    renderStep([{ ...iphone16pro, quantity: '2' }, { ...caseItem, quantity: '10' }], { subtotal: 87300 });
    expect(screen.getByText(/รวม 2 รายการ · 12 ชิ้น/)).toBeInTheDocument();
    expect(screen.getByText('87,300.00 บาท')).toBeInTheDocument();
  });
});

describe('StepItems — VAT column (owner 2026-12-03 แบบ ก: "อยากให้เห็นช่อง VAT ด้วย")', () => {
  const phone: ItemForm = { ...iphone16pro, storage: '256GB', color: 'Black Titanium', unitPrice: '41234.56' };
  const two: ItemForm = { ...iphone16pro, model: 'iPhone 16 Pro', quantity: '2', unitPrice: '38000' };
  const cells = () => screen.getAllByTestId('row-vat').map((c) => c.textContent);

  it('VAT supplier: chip, headers say the price is before VAT, each row shows its VAT and the total with VAT', () => {
    renderStep([phone, two], { supplierHasVat: true, subtotal: 117234.56 });
    expect(screen.getByText('คิด VAT 7%')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'ราคา/ชิ้น ก่อน VAT' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'VAT 7% ของแถวนี้' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'รวม รวม VAT' })).toBeInTheDocument();
    expect(cells()).toEqual(['+2,886.42', '+5,320.00']);
    expect(row(1).getByText('44,120.98')).toBeInTheDocument();
    expect(row(2).getByText('81,320.00')).toBeInTheDocument();
  });

  it('VAT supplier: footer splits before VAT + VAT 7% = with VAT (same formula as the summary)', () => {
    renderStep([phone, two], { supplierHasVat: true, subtotal: 117234.56 });
    const footer = within(screen.getByTestId('vat-breakdown'));
    expect(footer.getByText('ยอดก่อน VAT')).toBeInTheDocument();
    expect(footer.getByText('117,234.56')).toBeInTheDocument();
    expect(footer.getByText('8,206.42')).toBeInTheDocument();
    expect(footer.getByText('ยอดรวม VAT')).toBeInTheDocument();
    expect(footer.getByText('125,440.98 บาท')).toBeInTheDocument();
    expect(screen.getByText(/ใส่ส่วนลดได้ในขั้น สรุป \+ จ่ายเงิน แล้ว VAT จะคิดใหม่หลังหักส่วนลด/)).toBeInTheDocument();
  });

  it('receive wording: cost labels in the footer', () => {
    renderStep([phone], {
      supplierHasVat: true,
      subtotal: 41234.56,
      labels: { total: 'รวมทุน', footerTotal: 'ต้นทุนรวม', footerBeforeVat: 'ต้นทุนก่อน VAT', footerWithVat: 'ต้นทุนรวม VAT' },
    });
    expect(screen.getByText('ต้นทุนก่อน VAT')).toBeInTheDocument();
    expect(screen.getByText('ต้นทุนรวม VAT')).toBeInTheDocument();
    expect(screen.getByText('44,120.98 บาท')).toBeInTheDocument();
  });

  it('non-VAT supplier: the column stays and says ไม่คิด, totals are the price as paid', () => {
    renderStep([phone, caseItem], { supplierHasVat: false, subtotal: 41234.56 });
    expect(screen.getAllByText('ไม่คิด VAT').length).toBeGreaterThan(0);
    expect(screen.getByRole('columnheader', { name: 'VAT ไม่คิด' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'รวม ไม่มี VAT' })).toBeInTheDocument();
    expect(cells()).toEqual(['ไม่คิด', 'ไม่คิด']); // accessory rows too
    expect(row(1).getByText('41,234.56')).toBeInTheDocument();
    expect(screen.queryByTestId('vat-breakdown')).toBeNull();
    expect(screen.getByText('41,234.56 บาท')).toBeInTheDocument();
    expect(screen.getByText(/ไม่จด VAT — ราคาในตารางคือยอดที่จ่ายจริง/)).toBeInTheDocument();
  });

  it('no supplier yet: the column shows a dash and the chip asks for a supplier', () => {
    renderStep([phone], { subtotal: 41234.56 });
    expect(screen.getByText('VAT: รอเลือกผู้ขาย')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'VAT' })).toBeInTheDocument();
    expect(cells()).toEqual(['—รอเลือกผู้ขาย']);
    expect(row(1).getByText('41,234.56')).toBeInTheDocument();
    expect(screen.queryByTestId('vat-breakdown')).toBeNull();
  });

  it('the empty state spans every column', () => {
    renderStep([], { supplierHasVat: true });
    expect(screen.getByText('ยังไม่มีรายการ').closest('td')).toHaveAttribute('colspan', '10');
  });
});

