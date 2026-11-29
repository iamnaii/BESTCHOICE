import {
  buildFollowUpTodo,
  CRM_FOLLOWUP_TAG,
  followUpRequestKey,
  followUpWindow,
  waitedDays,
  type ApprovedFollowUp,
} from './crm-followup.rules';

const DAY = 86_400_000;
/** 09:25 น. วันที่ 1 ธ.ค. 2026 เวลาไทย */
const NOW = new Date('2026-12-01T02:25:00.000Z');

const approved: ApprovedFollowUp = {
  approvalId: 'approval-9',
  customerId: 'cust-2',
  customerName: 'สมหญิง รักดี',
  approvedAt: new Date('2026-11-26T09:00:00.000Z'),
  approverId: 'mgr-1',
};

describe('crm-followup rules', () => {
  it('followUpWindow: cutoff ถอยตามเกณฑ์ และ oldest ถอยตามเพดานอายุ เป็นช่วง 24 ชั่วโมงเต็ม', () => {
    const window = followUpWindow(NOW, 3, 14);
    expect(window.cutoff.toISOString()).toBe('2026-11-28T02:25:00.000Z');
    expect(window.oldest.toISOString()).toBe('2026-11-17T02:25:00.000Z');
  });

  it('waitedDays ปัดลง — ครบ 3 วันพอดีนับ 3 ขาด 1 มิลลิวินาทีนับ 2', () => {
    expect(waitedDays(new Date(NOW.getTime() - 3 * DAY), NOW)).toBe(3);
    expect(waitedDays(new Date(NOW.getTime() - 3 * DAY + 1), NOW)).toBe(2);
  });

  it('followUpRequestKey ผูกกับการอนุมัติ ไม่ผูกกับลูกค้า', () => {
    expect(followUpRequestKey('approval-9')).toBe('crm-followup:credit-approved:approval-9');
  });

  it('งานเครดิตผ่านยังไม่ทำสัญญา: หัวเรื่อง ข้อความ แท็ก และวันครบกำหนด = เวลาที่สร้าง', () => {
    expect(buildFollowUpTodo(approved, NOW)).toEqual({
      requestKey: 'crm-followup:credit-approved:approval-9',
      title: 'เครดิตผ่านแล้วยังไม่ทำสัญญา — สมหญิง รักดี ผ่านมา 4 วัน',
      description: [
        'อนุมัติยอดผ่อนเมื่อ 2026-11-26 ลูกค้ายังไม่มีสัญญา',
        'ติดต่อลูกค้าเพื่อนัดทำสัญญา แล้วสร้างสัญญาที่ /contracts/create?customerId=cust-2',
        'หน้าลูกค้า: /customers/cust-2',
        'ถ้าลูกค้าไม่ต่อแล้ว กด "ติดป้ายหลุด" ที่หน้าลูกค้า',
        'ข้อมูล ณ 2026-12-01 (เวลาไทย)',
      ].join('\n'),
      priority: 'MEDIUM',
      tags: [CRM_FOLLOWUP_TAG, 'crm-followup:credit-approved'],
      dueDate: NOW,
    });
  });

  it('ข้อความงานไม่มีเบอร์โทร เลขบัตร คะแนน หรือยอดเงิน', () => {
    const { title, description } = buildFollowUpTodo(approved, NOW);
    const text = `${title}\n${description}`;
    expect(text).not.toMatch(/\d{9,}/);
    expect(text).not.toMatch(/บาท|คะแนน/);
  });
});
