import { IsEnum, IsInt, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { Transform, Type } from 'class-transformer';

export class InstallmentPreviewDto {
  @IsString()
  productId!: string;

  @IsEnum(['BC', 'GFIN'])
  provider!: 'BC' | 'GFIN';

  /** GFIN ไม่ส่ง = งวดตั้งต้นของเครื่อง (งวดเรท 2 ของราคากลาง ไม่มีแล้วเพดานกติกา OVER) · BC ต้องส่ง */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(36)
  months?: number;

  /** อ่านจากค่าดิบแบบเดียวกับ customDownAmount: `?downPct=` ว่าง/ช่องว่างล้วน = ไม่ได้ส่ง (ไม่ใช่ 0) */
  @IsOptional()
  @Transform(({ obj }) => {
    const raw = (obj as { downPct?: unknown }).downPct;
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw === 'number') return raw;
    const text = String(raw).trim();
    if (text === '') return undefined;
    return Number(text);
  })
  @IsNumber({}, { message: 'สัดส่วนเงินดาวน์ต้องเป็นตัวเลข' })
  @Min(0, { message: 'สัดส่วนเงินดาวน์ต้องไม่ติดลบ' })
  @Max(1, { message: 'สัดส่วนเงินดาวน์ต้องไม่เกิน 1' })
  downPct?: number;

  /**
   * เงินดาวน์เป็นบาท — BC: ใช้แทน downPct · GFIN: ดาวน์ที่ลูกค้าวาง ปัดขึ้นหลักร้อย (สเปค 2026-11-30) · ต่ำกว่าขั้นต่ำ = คิดที่ขั้นต่ำ + atMinimum
   * อ่านจากค่าดิบ (`obj`) แบบเดียวกับ `ListProductsDto.downAmount`: `?customDownAmount=` ที่เป็นสตริงว่าง/ช่องว่างล้วน
   * ต้องเป็น "ไม่ได้ส่ง" ไม่ใช่ 0 (enableImplicitConversion แปลง '' เป็น 0 → ยกเป็นขั้นต่ำ + ธง "ดาวน์ขั้นต่ำ")
   */
  @IsOptional()
  @Transform(({ obj }) => {
    const raw = (obj as { customDownAmount?: unknown }).customDownAmount;
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw === 'number') return raw;
    const text = String(raw).trim();
    if (text === '') return undefined;
    return Number(text);
  })
  @IsNumber({}, { message: 'เงินดาวน์ต้องเป็นตัวเลข' })
  @Min(0, { message: 'เงินดาวน์ต้องไม่ติดลบ' })
  @Max(9_999_999, { message: 'เงินดาวน์เกินจำนวนที่รับได้' })
  customDownAmount?: number;
}
