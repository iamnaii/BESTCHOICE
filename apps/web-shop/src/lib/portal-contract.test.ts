import { describe, expect, it } from 'vitest';
import {
  canPayInstallment,
  canPayoff,
  contractStatus,
  daysUntilDue,
  daysUntilLabel,
  firstName,
  historySummary,
  installmentDue,
  isPayableContract,
  nextInstallment,
  paymentMethodLabel,
  pickInitialContractIndex,
  scheduleWindow,
  warrantyStatusLine,
  warrantyTimelineAria,
} from './portal-contract';
import {
  NOW,
  contract,
  deviceWarranty,
  historyResponse,
  payment,
  shopWarrantyDevice,
} from '@/test/portal-fixtures';

describe('สูตรหน้าสัญญา', () => {
  it('ชื่อเล่นสำหรับคำทักทาย — ตัดคำนำหน้า', () => {
    expect(firstName('สมหญิง ใจดี')).toBe('สมหญิง');
    expect(firstName('นางสาว สมหญิง ใจดี')).toBe('สมหญิง');
    expect(firstName('  วีระ  ')).toBe('วีระ');
  });

  it('สัญญาที่ชำระได้ = ACTIVE / OVERDUE / DEFAULT (ชุดเดียวกับ POST pay)', () => {
    for (const status of ['ACTIVE', 'OVERDUE', 'DEFAULT']) {
      expect(isPayableContract({ status })).toBe(true);
    }
    for (const status of ['COMPLETED', 'EARLY_PAYOFF', 'TERMINATED', 'CLOSED_BAD_DEBT']) {
      expect(isPayableContract({ status })).toBe(false);
    }
  });

  it('เลือกสัญญาที่ยังผ่อนอยู่ก่อน', () => {
    const done = contract({ status: 'COMPLETED' }, 12);
    const active = contract({ id: 'c2' });
    expect(pickInitialContractIndex([done, active])).toBe(1);
    expect(pickInitialContractIndex([done])).toBe(0);
  });

  it('ยอดงวด = ค่างวด + ค่าปรับ − ชำระแล้ว (สูตร calcOutstanding ของ API)', () => {
    expect(installmentDue({ amountDue: 1515.83, lateFee: 50, amountPaid: 500.1 })).toBe(1065.73);
    expect(installmentDue({ amountDue: 1515.83, lateFee: 0, amountPaid: 0 })).toBe(1515.83);
  });

  it('งวดถัดไป = งวดแรกที่ยังไม่ PAID ตามเลขงวด', () => {
    const c = contract();
    expect(nextInstallment(c)?.installmentNo).toBe(5);
    expect(nextInstallment(contract({ status: 'COMPLETED' }, 12))).toBeNull();
    const shuffled = contract({ payments: [payment(2), payment(1, { status: 'PAID' })] });
    expect(nextInstallment(shuffled)?.installmentNo).toBe(2);
  });

  it('ปุ่มชำระ/ปิดยอด เฉพาะสัญญาที่ชำระได้และยังมีงวดค้าง', () => {
    expect(canPayInstallment(contract())).toBe(true);
    expect(canPayoff(contract())).toBe(true);
    expect(canPayInstallment(contract({ status: 'TERMINATED' }))).toBe(false);
    expect(canPayoff(contract({ status: 'COMPLETED' }, 12))).toBe(false);
  });

  it('วันถึงกำหนดตามปฏิทินไทย (mockup "อีก 15 วัน")', () => {
    const due = contract().payments[4].dueDate;
    expect(daysUntilDue(due, NOW)).toBe(15);
    expect(daysUntilLabel(15)).toBe('อีก 15 วัน');
    expect(daysUntilLabel(0)).toBe('วันนี้');
    expect(daysUntilLabel(-3)).toBe('เลยกำหนด 3 วัน');
  });

  it('ตาราง 4 แถวรอบงวดถัดไป (mockup งวด 3–6)', () => {
    expect(scheduleWindow(contract()).map((p) => p.installmentNo)).toEqual([3, 4, 5, 6]);
    expect(scheduleWindow(contract({}, 0)).map((p) => p.installmentNo)).toEqual([1, 2, 3, 4]);
    expect(scheduleWindow(contract({}, 12)).map((p) => p.installmentNo)).toEqual([9, 10, 11, 12]);
  });

  it('ป้ายสถานะสัญญามีข้อความเสมอ', () => {
    expect(contractStatus('ACTIVE')).toEqual({ label: 'กำลังผ่อน', tone: 'primary' });
    expect(contractStatus('OVERDUE')).toEqual({ label: 'ค้างชำระ', tone: 'warning' });
    expect(contractStatus('COMPLETED')).toEqual({ label: 'ผ่อนครบแล้ว', tone: 'success' });
    expect(contractStatus('EARLY_PAYOFF')).toEqual({ label: 'ปิดยอดแล้ว', tone: 'success' });
    expect(contractStatus('TERMINATED')).toEqual({ label: 'สิ้นสุดสัญญา', tone: 'neutral' });
  });

  it('วิธีชำระ (mockup History) · ไม่รู้จัก = ว่าง', () => {
    expect(paymentMethodLabel('QR_EWALLET')).toBe('QR พร้อมเพย์');
    expect(paymentMethodLabel('CASH')).toBe('เงินสดที่สาขา');
    expect(paymentMethodLabel('BANK_TRANSFER')).toBe('โอนเงิน');
    expect(paymentMethodLabel(null)).toBe('');
    expect(paymentMethodLabel('SOMETHING')).toBe('');
  });

  it('บรรทัดประกันบนหน้าสัญญา (mockup "อยู่ในประกันศูนย์ · ถึง 9 ส.ค. 2570")', () => {
    expect(warrantyStatusLine(deviceWarranty())).toBe('อยู่ในประกันศูนย์ · ถึง 9 ส.ค. 2570');
    expect(warrantyStatusLine(shopWarrantyDevice())).toBe('อยู่ในประกันร้าน · ถึง 23 ก.พ. 2570');
    expect(warrantyStatusLine(deviceWarranty({ status: 'EXPIRED' }))).toBe('หมดประกันแล้ว');
  });

  it('คำอธิบายแถบเวลาประกันสำหรับโปรแกรมอ่านหน้าจอ', () => {
    expect(warrantyTimelineAria(shopWarrantyDevice())).toBe(
      'ประกันร้าน: 7 วันแรกเปลี่ยนเครื่องได้ถึง 2 ธ.ค. 2569 หลังจากนั้นซ่อม',
    );
    expect(warrantyTimelineAria(deviceWarranty())).toBeNull();
  });

  it('สรุปประวัติ (mockup "ชำระแล้ว 4 จาก 12 งวด · รวม 6,113.32 บาท")', () => {
    expect(historySummary(historyResponse().payments, contract())).toEqual({
      paid: 4,
      total: 12,
      sum: 6113.32,
    });
    expect(historySummary(historyResponse().payments)).toEqual({
      paid: 4,
      total: null,
      sum: 6113.32,
    });
  });
});
