import { IsNumber, IsOptional, IsUUID, Max, Min } from 'class-validator';

export class GfinSaleQuoteDto {
  @IsUUID() productId: string;
  @IsUUID() branchId: string;
  @IsNumber() @Min(0.01) netAmount: number;
  @IsOptional() @IsNumber() @Min(0) @Max(80) downPct?: number;
  /** เงินดาวน์ที่ลูกค้าวางเป็นบาท — ส่งมาแล้วชนะ downPct */
  @IsOptional()
  @IsNumber({}, { message: 'กรุณาระบุเงินดาวน์ให้ถูกต้อง' })
  @Min(0, { message: 'กรุณาระบุเงินดาวน์ให้ถูกต้อง' })
  downAmount?: number;
}
