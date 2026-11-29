import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreditFunnelQueryDto } from './credit-funnel-query.dto';

const errorsOf = async (query: Record<string, unknown>) =>
  validate(plainToInstance(CreditFunnelQueryDto, query));

describe('CreditFunnelQueryDto', () => {
  it.each([{}, { period: '30d' }, { period: '90d' }, { period: 'year' }])('รับ %j', async (q) => {
    expect(await errorsOf(q)).toHaveLength(0);
  });
  it('ค่าอื่นได้ข้อความไทย', async () => {
    const [error] = await errorsOf({ period: '7d' });
    expect(Object.values(error.constraints ?? {})).toEqual([
      'ช่วงเวลาไม่ถูกต้อง (30d, 90d หรือ year)',
    ]);
  });
});
