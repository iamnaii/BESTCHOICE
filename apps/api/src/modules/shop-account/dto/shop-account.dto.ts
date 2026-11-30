import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class ShopOtpRequestDto {
  @IsString({ message: 'กรุณาระบุเบอร์โทร' })
  @MaxLength(32, { message: 'เบอร์โทรไม่ถูกต้อง' })
  phone!: string;
}

export class ShopOtpVerifyDto {
  @IsString({ message: 'กรุณาระบุรหัส OTP' })
  @MaxLength(16, { message: 'รหัส OTP ไม่ถูกต้อง' })
  otp!: string;

  /**
   * ติ๊ก "จำเครื่องนี้ 30 วัน" — ไม่ส่ง = จำ (หน้าจอติ๊กไว้เป็นค่าเริ่มต้น) · ชนิด unknown: ValidationPipe กลางเปิด
   * `enableImplicitConversion` ถ้าประกาศเป็น boolean สตริง "false" จะกลายเป็น true
   */
  @IsOptional()
  @IsIn([true, false], { message: 'ค่าจำเครื่องไม่ถูกต้อง' })
  remember?: unknown;
}
