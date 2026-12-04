import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useEffect } from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { toast } from 'sonner';
import { LEAVE_PURCHASE_MESSAGE, PurchasePage } from './PurchasePage';
import { usePOForm } from '../hooks/usePOForm';
import { useCreatePoWizard } from '../hooks/useCreatePoWizard';
import { computePoTotals } from '../poTotals';
import type { ItemForm, SupplierOption } from '../types';

vi.mock('@/components/contacts/ContactCombobox', () => ({
  ContactCombobox: ({
    value,
    placeholder,
    onSelect,
  }: {
    value: string;
    placeholder?: string;
    onSelect: (r: { childId: string }) => void;
  }) => (
    <button
      type="button"
      role="combobox"
      aria-label="ผู้ขาย"
      onClick={() => onSelect({ childId: 's1' })}
    >
      {value || placeholder}
    </button>
  ),
}));
vi.mock('@/hooks/useIsMobile', () => ({ useIsMobile: () => false }));
// ช่องวันที่จริง (วว/ดด/ปปปป พ.ศ.) อ่านอย่างเดียว + ปฏิทิน — แทนด้วย <input> ที่รับ ISO ตรง ๆ (ส่ง id/aria-* ต่อให้หาด้วยป้ายได้)
vi.mock('@/components/ui/ThaiDateInput', () => ({
  default: ({
    value,
    onChange,
    className: _className,
    ...rest
  }: {
    value: string;
    onChange: (e: { target: { value: string } }) => void;
    className?: string;
    [key: string]: unknown;
  }) => <input {...rest} value={value} onChange={(e) => onChange({ target: { value: e.target.value } })} />,
}));
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));
// ราคากลาง (หน้าเพิ่มเครื่องใช้ตัวเดียวกัน) ตอบ 3 ราคา · ตัวตรวจเลขซ้ำ/งวดปิดของช่องเอกสาร (ข3) — ไม่มีอะไรซ้ำ งวดเปิด
vi.mock('@/lib/api', () => ({
  default: {
    get: vi.fn((url: string) =>
      Promise.resolve({
        data: url.startsWith('/pricing-templates/lookup')
          ? {
              cashPrice: '45900.00',
              installmentBestchoicePrice: '49900.00',
              installmentFinancePrice: '52900.00',
              rate1TermMonths: 12,
              rate1DownPayment: null,
              rate2TermMonths: null,
            }
          : { duplicates: [], periodClosed: false },
      }),
    ),
  },
}));

const blank: ItemForm = {
  brand: '',
  category: '',
  model: '',
  color: '',
  storage: '',
  quantity: '1',
  unitPrice: '',
  accessoryType: '',
  accessoryBrand: '',
};
const phone: ItemForm = {
  ...blank,
  brand: 'Apple',
  category: 'PHONE_NEW',
  model: 'iPhone 17 Pro',
  color: 'Deep Blue',
  storage: '256GB',
  quantity: '1',
  unitPrice: '42900',
};
const film: ItemForm = {
  ...blank,
  category: 'ACCESSORY',
  accessoryType: 'F1601',
  accessoryBrand: 'iStar',
  model: 'ฟิล์มกระจก iPhone 16 - iStar',
  quantity: '1',
  unitPrice: '35',
  sourceName: 'ฟิล์มกระจก iPhone 16 - iStar',
  sourceCode: 'F1601',
  sourceInStock: 13,
};
const supplier: SupplierOption = {
  id: 's1',
  name: 'ขนิษฐา คล้ายมณี',
  contactName: null,
  hasVat: false,
  paymentMethods: [{ paymentMethod: 'CASH', isDefault: true }],
};

type Mut = { isPending: boolean; mutate: ReturnType<typeof vi.fn> };
interface HarnessProps {
  initialItems: ItemForm[];
  createMutation: Mut;
  directReceiveMutation: Mut;
  onClose?: () => void;
  confirmClose?: (message: string, proceed: () => void) => void;
  isOpen?: boolean;
}
function Harness({
  initialItems,
  createMutation,
  directReceiveMutation,
  onClose = vi.fn(),
  confirmClose,
  isOpen = true,
}: HarnessProps) {
  const poForm = usePOForm({ createMutation: createMutation as never, suppliers: [supplier] });
  const wizard = useCreatePoWizard({
    isOpen,
    form: poForm.form,
    setForm: poForm.setForm,
    items: poForm.items,
    setItems: poForm.setItems,
    selectedSupplier: poForm.selectedSupplier,
  });
  const { setItems } = poForm;
  useEffect(() => {
    setItems(initialItems);
  }, [initialItems, setItems]);
  const totals = computePoTotals({
    items: poForm.items,
    discount: poForm.form.discount,
    discountAfterVat: poForm.form.discountAfterVat,
    supplierHasVat: poForm.supplierHasVat,
  });
  return (
    <PurchasePage
      isOpen={isOpen}
      onClose={onClose}
      confirmClose={confirmClose}
      form={poForm.form}
      setForm={poForm.setForm}
      items={poForm.items}
      removeItem={poForm.removeItem}
      duplicateItem={poForm.duplicateItem}
      updateItem={poForm.updateItem}
      toggleModel={poForm.toggleModel}
      addCatalogItem={poForm.addCatalogItem}
      addAccessoryItem={poForm.addAccessoryItem}
      addExistingAccessoryItem={poForm.addExistingAccessoryItem}
      searchAccessorySkus={vi.fn().mockResolvedValue([])}
      suppliers={[supplier]}
      suppliersLoading={false}
      suppliersError={false}
      selectedSupplier={poForm.selectedSupplier}
      onSupplierSelect={async ({ childId }) =>
        poForm.setForm((f) => ({ ...f, supplierId: childId }))
      }
      supplierHasVat={poForm.supplierHasVat}
      subtotal={poForm.subtotal}
      createMutation={createMutation as never}
      handleCreate={poForm.handleCreate}
      attachmentUrl={poForm.attachmentUrl}
      setAttachmentUrl={poForm.setAttachmentUrl}
      formAttachments={poForm.formAttachments}
      setFormAttachments={poForm.setFormAttachments}
      wizard={wizard}
      totals={totals}
      directReceiveMutation={directReceiveMutation as never}
    />
  );
}

const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

function renderPage(
  initialItems: ItemForm[] = [phone, film],
  extra: Pick<HarnessProps, 'onClose' | 'confirmClose'> = {},
) {
  localStorage.clear();
  const createMutation: Mut = { isPending: false, mutate: vi.fn() };
  const directReceiveMutation: Mut = { isPending: false, mutate: vi.fn() };
  render(
    <QueryClientProvider client={newClient()}>
      <Harness
        initialItems={initialItems}
        createMutation={createMutation}
        directReceiveMutation={directReceiveMutation}
        {...extra}
      />
    </QueryClientProvider>,
  );
  return { createMutation, directReceiveMutation };
}
/** ปิดแล้วเปิดใหม่ในหน้าเดิม (คอมโพเนนต์ไม่ถูก unmount) — เหมือนกดปิดแล้วกด "ซื้อสินค้า" อีกครั้ง */
function renderReopenable(initialItems: ItemForm[]) {
  localStorage.clear();
  const createMutation: Mut = { isPending: false, mutate: vi.fn() };
  const directReceiveMutation: Mut = { isPending: false, mutate: vi.fn() };
  const client = newClient();
  const ui = (isOpen: boolean) => (
    <QueryClientProvider client={client}>
      <Harness
        initialItems={initialItems}
        createMutation={createMutation}
        directReceiveMutation={directReceiveMutation}
        isOpen={isOpen}
      />
    </QueryClientProvider>
  );
  const { rerender } = render(ui(true));
  return {
    reopen: () => {
      rerender(ui(false));
      rerender(ui(true));
    },
  };
}

const page = () => screen.getByRole('form', { name: 'ซื้อสินค้า' });
const stepLabels = () =>
  within(page())
    .getAllByRole('listitem')
    .map((li) => li.textContent?.trim());
const pickSupplier = () => fireEvent.click(screen.getByRole('combobox', { name: 'ผู้ขาย' }));
const enter = (el: HTMLElement) => fireEvent.keyDown(el, { key: 'Enter' });
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

/** ผู้ขาย → ของถึงแล้ว → ตรวจรับ */
function toInspect(pieces: number) {
  pickSupplier();
  fireEvent.click(screen.getByRole('radio', { name: /ของถึงแล้ว/ }));
  fireEvent.click(screen.getByRole('button', { name: `ถัดไป: ตรวจรับ ${pieces} ชิ้น` }));
}

/** เครื่องที่ 1: สแกน IMEI → Enter → ซีเรียล → Enter = ผ่านเอง (ผ่านไม่ต้องติ๊กอะไร) → เลือก ไทย/นอก (บังคับ เจ้าของ 4/12) */
function scanFirstPhone(imei = '356000000090601', serial = 'QASN0906A') {
  fireEvent.click(screen.getByRole('button', { name: 'ยังไม่สแกน' }));
  const imeiInput = screen.getByLabelText('IMEI เครื่องที่ 1');
  type(imeiInput, imei);
  enter(imeiInput);
  const serialInput = screen.getByLabelText('ซีเรียลเครื่องที่ 1');
  type(serialInput, serial);
  enter(serialInput);
  fireEvent.click(
    within(
      screen.getByRole('group', { name: 'เครื่องที่ 1 เครื่องไทย หรือ เครื่องนอก' }),
    ).getByRole('button', { name: 'ไทย' }),
  );
}

beforeEach(() => {
  vi.mocked(toast.error).mockClear();
});

describe('PurchasePage — ซื้อสินค้าแบบเต็มหน้า: สั่งซื้อล่วงหน้า และ ของถึงแล้ว (owner 2026-09-06 · เต็มหน้า 2026-12-03)', () => {
  it('opens in PO mode: supplier + items on one step, dates shown, two steps, locked until a supplier is picked', () => {
    renderPage();
    expect(screen.getByRole('heading', { name: 'ซื้อสินค้า' })).toBeInTheDocument();
    // a page, not a popup
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('radio', { name: /สั่งซื้อล่วงหน้า/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(stepLabels()).toEqual(['ผู้ขาย + รายการ', 'สรุป + จ่ายเงิน']);
    expect(screen.getByText('วันที่สั่ง', { exact: false })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'ราคา/ชิ้น' })).toBeInTheDocument();
    const next = screen.getByRole('button', { name: 'ถัดไป: สรุป + จ่ายเงิน' });
    expect(next).toBeDisabled();
    expect(screen.getByText('เลือกผู้ขายก่อน')).toBeInTheDocument();
    // no supplier yet → the table can't say whether VAT is added
    expect(screen.getByText('VAT: รอเลือกผู้ขาย')).toBeInTheDocument();
    pickSupplier();
    expect(screen.getByRole('button', { name: 'ถัดไป: สรุป + จ่ายเงิน' })).toBeEnabled();
    // the picked supplier is not VAT-registered → every row says ไม่คิด (owner 2026-12-03 แบบ ก)
    expect(screen.queryByText('VAT: รอเลือกผู้ขาย')).toBeNull();
    expect(screen.getAllByTestId('row-vat').map((c) => c.textContent)).toEqual([
      'ไม่คิด',
      'ไม่คิด',
    ]);
    expect(document.querySelector('button[type="submit"]')).toBeNull();
  });

  it('PO mode: ถัดไป → summary → สร้าง PO submits through handleCreate', () => {
    const { createMutation, directReceiveMutation } = renderPage();
    pickSupplier();
    fireEvent.click(screen.getByRole('button', { name: 'ถัดไป: สรุป + จ่ายเงิน' }));
    expect(screen.getByRole('region', { name: 'สรุปใบสั่งซื้อ' })).toHaveTextContent('สั่ง');
    const create = screen.getByRole('button', { name: 'สร้าง PO' });
    expect(create).toHaveAttribute('type', 'button');
    fireEvent.click(create);
    expect(createMutation.mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        supplierId: 's1',
        items: expect.arrayContaining([
          expect.objectContaining({ model: 'iPhone 17 Pro', unitPrice: 42900 }),
        ]),
      }),
    );
    expect(directReceiveMutation.mutate).not.toHaveBeenCalled();
  });

  it('switching to ของถึงแล้ว hides the dates, relabels to cost, adds ตรวจรับ and counts the pieces to inspect', () => {
    renderPage();
    pickSupplier();
    fireEvent.click(screen.getByRole('radio', { name: /ของถึงแล้ว/ }));
    expect(screen.getByRole('radio', { name: /ของถึงแล้ว/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(stepLabels()).toEqual(['ผู้ขาย + รายการ', 'ตรวจรับ', 'สรุป + จ่ายเงิน']);
    expect(screen.queryByText('วันที่คาดรับสินค้า')).toBeNull();
    // supplier ไม่จด VAT → the price header says it is the amount actually paid
    expect(
      screen.getByRole('columnheader', { name: 'ราคาทุน/ชิ้น ราคาที่จ่ายจริง' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ถัดไป: ตรวจรับ 2 ชิ้น' })).toBeEnabled();
    // the rows survive the switch
    expect(screen.getByRole('row', { name: /รายการ #1: iPhone 17 Pro/ })).toBeInTheDocument();
  });

  it('receive mode: ตรวจรับในตาราง (ราคา 3 ช่องขึ้นเองจากราคากลาง) → สรุป + จ่ายเงิน → ยืนยันรับเข้าตรง', async () => {
    const { createMutation, directReceiveMutation } = renderPage();
    toInspect(2);
    expect(
      screen.getByRole('heading', { name: 'ซื้อสินค้า — ตรวจรับ' }),
    ).toBeInTheDocument();
    // every piece in one table: the phone row + the counted accessory line
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'IMEI *' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'ซีเรียล *' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'ไทย / นอก *' })).toBeInTheDocument();
    scanFirstPhone();
    // scanning both = ผ่าน; the three prices come from the price template like the add-device page
    expect(await screen.findByRole('button', { name: /^ราคาเงินสด 45,900 บาท/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^ราคาผ่อน BESTCHOICE 49,900 บาท/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^ราคาผ่อน GFIN 52,900 บาท/ })).toBeInTheDocument();
    // the film still needs its cash price — the gap bar says so
    expect(screen.getByTestId('receiving-gaps')).toBeInTheDocument();
    type(screen.getByLabelText('ราคาเงินสดต่อชิ้น'), '150');
    expect(screen.getByText('ตรวจครบทุกชิ้นแล้ว')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'ถัดไป: สรุป + จ่ายเงิน' }));
    expect(
      screen.getByRole('heading', { name: 'ซื้อสินค้า — สรุป + จ่ายเงิน' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'สรุปใบสั่งซื้อ' })).toHaveTextContent(
      'รับเข้าวันนี้',
    );
    fireEvent.change(screen.getByRole('combobox', { name: 'สถานะการจ่าย' }), {
      target: { value: 'FULLY_PAID' },
    });
    // ก้อน 2 (2026-10-05): จ่ายทันที = โอนธนาคารเท่านั้น (เงินสดของผู้ขายถูกตัดจากตัวเลือก) + สลิปบังคับ
    expect(
      Array.from(
        (screen.getByRole('combobox', { name: 'วิธีจ่ายเงิน' }) as HTMLSelectElement).options,
      ).map((o) => o.textContent),
    ).not.toContain('เงินสด');
    fireEvent.change(screen.getByRole('combobox', { name: 'วิธีจ่ายเงิน' }), {
      target: { value: 'BANK_TRANSFER' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'ลิงก์เอกสาร' }), {
      target: { value: 'https://x/slip.jpg' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'เพิ่ม' }));
    // ข3: ผู้ขายไม่จด VAT → ใบส่งของ / ใบแจ้งหนี้ ไว้ให้ก่อน · ยังไม่กรอกเลขที่/วันที่ = ยืนยันไม่ได้
    expect(screen.getByRole('radio', { name: 'ใบส่งของ / ใบแจ้งหนี้' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: 'ยืนยันรับเข้าตรง 2 ชิ้น' }));
    expect(directReceiveMutation.mutate).not.toHaveBeenCalled();
    expect(screen.getByText('กรุณากรอกเลขที่เอกสาร')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('เลขที่เอกสาร'), { target: { value: 'DN-0906' } });
    fireEvent.change(screen.getByLabelText('วันที่ในเอกสาร'), { target: { value: '2026-09-05' } });
    fireEvent.click(screen.getByRole('button', { name: 'ยืนยันรับเข้าตรง 2 ชิ้น' }));
    expect(directReceiveMutation.mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        supplierDocType: 'DELIVERY_NOTE',
        supplierDocNumber: 'DN-0906',
        supplierDocDate: '2026-09-05',
        supplierId: 's1',
        paymentStatus: 'FULLY_PAID',
        paymentMethod: 'BANK_TRANSFER',
        paidAmount: 42935,
        attachments: ['https://x/slip.jpg'],
        items: expect.arrayContaining([
          expect.objectContaining({
            imeiSerial: '356000000090601',
            serialNumber: 'QASN0906A',
            status: 'PASS',
            deviceOrigin: 'THAI',
            sellingPrice: '45900',
            installmentPrice: '49900',
            financePrice: '52900',
          }),
          expect.objectContaining({ category: 'ACCESSORY', status: 'PASS', sellingPrice: '150' }),
        ]),
      }),
    );
    expect(createMutation.mutate).not.toHaveBeenCalled();
    expect(document.querySelector('button[type="submit"]')).toBeNull();
  });

  it('ข3: ปิดแล้วเปิดใหม่ ช่องเอกสารกลับเป็นค่าเริ่มต้น — ไม่หยิบเลขที่ของบิลก่อนไปใช้ซ้ำ', () => {
    const { reopen } = renderReopenable([film]);
    const toSummary = () => {
      toInspect(1);
      type(screen.getByLabelText('ราคาเงินสดต่อชิ้น'), '150');
      fireEvent.click(screen.getByRole('button', { name: 'ถัดไป: สรุป + จ่ายเงิน' }));
    };
    toSummary();
    fireEvent.click(screen.getByRole('radio', { name: 'บิลเงินสด' }));
    fireEvent.change(screen.getByLabelText('เลขที่เอกสาร'), { target: { value: 'CB-เก่า' } });
    fireEvent.change(screen.getByLabelText('วันที่ในเอกสาร'), { target: { value: '2026-09-05' } });
    fireEvent.click(screen.getByRole('button', { name: 'ยืนยันรับเข้าตรง 1 ชิ้น' }));

    reopen();
    toSummary();
    expect(screen.getByRole('radio', { name: 'ใบส่งของ / ใบแจ้งหนี้' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByLabelText('เลขที่เอกสาร')).toHaveValue('');
    expect(screen.getByLabelText('วันที่ในเอกสาร')).toHaveValue('');
    // ข้อความ error จากรอบก่อนต้องไม่ค้าง
    expect(screen.queryByText('กรุณากรอกเลขที่เอกสาร')).toBeNull();
  });

  it('receive mode: ถัดไปไม่ได้ขณะยังมีแถวกรอกไม่ครบ — บอกแถวที่ขาดแล้วอยู่ขั้นตรวจรับต่อ', () => {
    const { directReceiveMutation } = renderPage([phone]);
    toInspect(1);
    fireEvent.click(screen.getByRole('button', { name: 'ถัดไป: สรุป + จ่ายเงิน' }));
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/^ยังกรอกไม่ครบ — เครื่องที่ 1/));
    expect(screen.getByRole('heading', { name: 'ซื้อสินค้า — ตรวจรับ' })).toBeInTheDocument();
    expect(directReceiveMutation.mutate).not.toHaveBeenCalled();
  });

  it('กลับไปแก้รายการแล้วกดถัดไปอีกครั้ง ผลตรวจที่กรอกไว้ไม่หาย', async () => {
    renderPage([phone]);
    toInspect(1);
    scanFirstPhone();
    await screen.findByRole('button', { name: /^ราคาเงินสด 45,900 บาท/ });
    fireEvent.click(screen.getByRole('button', { name: 'ย้อนกลับ' }));
    fireEvent.click(screen.getByRole('button', { name: 'ถัดไป: ตรวจรับ 1 ชิ้น' }));
    expect(screen.getByRole('button', { name: 'แก้ IMEI 356000000090601' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'แก้ซีเรียล QASN0906A' })).toBeInTheDocument();
    expect(screen.getByText('ตรวจครบทุกชิ้นแล้ว')).toBeInTheDocument();
  });

  it('ออกจากหน้า: ยังไม่ได้กรอกผลตรวจ = ออกเลย · กรอกแล้ว = ถามก่อน', () => {
    const onClose = vi.fn();
    const confirmClose = vi.fn();
    renderPage([phone], { onClose, confirmClose });
    toInspect(1);
    fireEvent.click(screen.getByRole('button', { name: 'กลับ' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(confirmClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'ยังไม่สแกน' }));
    type(screen.getByLabelText('IMEI เครื่องที่ 1'), '3560');
    fireEvent.click(screen.getByRole('button', { name: 'กลับ' }));
    expect(confirmClose).toHaveBeenCalledWith(LEAVE_PURCHASE_MESSAGE, onClose);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
