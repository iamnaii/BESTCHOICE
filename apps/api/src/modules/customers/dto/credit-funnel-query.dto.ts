import { IsIn, IsOptional } from 'class-validator';
import { CREDIT_FUNNEL_PERIODS } from '@installment/shared';

export class CreditFunnelQueryDto {
  /** ไม่ส่ง = 30 วันล่าสุด */
  @IsOptional()
  @IsIn([...CREDIT_FUNNEL_PERIODS], { message: 'ช่วงเวลาไม่ถูกต้อง (30d, 90d หรือ year)' })
  period?: string;
}
