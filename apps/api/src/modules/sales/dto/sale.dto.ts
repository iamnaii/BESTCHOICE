import { IsBoolean, MaxLength, MinLength, IsUUID, IsString, IsOptional, IsNumber, IsEnum, IsIn, IsArray, IsInt, Min, Max, ArrayMaxSize, ValidateNested } from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { TenderInputDto } from '../../shop-tenders/dto/tender-input.dto';
import { MAX_TENDERS } from '../../shop-tenders/shop-tender.util';

export class CreateSaleDto {
  @IsOptional() @IsUUID() promotionId?: string;
  @IsOptional() @IsUUID() priceId?: string;
  @IsOptional() @IsString() @MaxLength(128) downPaymentReference?: string;
  @IsUUID() @IsOptional() tradeInCreditId?: string;
  @IsString()
  @IsOptional()
  creditApprovalId?: string;

  @IsEnum(['CASH', 'INSTALLMENT', 'EXTERNAL_FINANCE'], { message: 'กรุณาระบุประเภทการขาย' })
  saleType: string;

  @IsString({ message: 'กรุณาระบุลูกค้า' })
  customerId: string;

  @IsString({ message: 'กรุณาระบุสินค้า' })
  productId: string;

  @IsString({ message: 'กรุณาระบุสาขา' })
  branchId: string;

  @IsNumber({}, { message: 'กรุณาระบุราคาขาย' })
  @Type(() => Number)
  sellingPrice: number;

  @IsNumber({}, { message: 'กรุณาระบุส่วนลด' })
  @IsOptional()
  @Type(() => Number)
  discount?: number;

  /** Managed owner self-approval seam; Task 6 supplies the full approval workflow. */
  @IsOptional()
  @IsString()
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @MinLength(3)
  @MaxLength(500)
  discountReason?: string;

  // T5-C1 — when a discount exceeds the per-role soft threshold (10% for
  // non-OWNER roles), the caller must attach the userId of a second-person
  // approver (manager who pre-agreed to the discount in person).
  @IsString({ message: 'secondApproverId ต้องเป็นข้อความ' })
  @IsOptional()
  secondApproverId?: string;

  // T6-C1 — optional loyalty points redeemed toward this sale. 1 point = 1 baht
  // off, applied on top of `discount`. Service validates balance + atomicity.
  @IsNumber({}, { message: 'loyaltyPointsRedeemed ต้องเป็นตัวเลข' })
  @IsOptional()
  @Type(() => Number)
  @Min(0, { message: 'loyaltyPointsRedeemed ต้องเป็น 0 หรือมากกว่า' })
  loyaltyPointsRedeemed?: number;

  // T5-C8 — required when product.wasPreviouslyDamaged=true. Attest that the
  // customer was told the phone has a damage history. Sale is also restricted
  // to OWNER / FINANCE_MANAGER in that case.
  @IsOptional()
  @IsBoolean()
  previouslyDamagedAcknowledged?: boolean;

  // Payment method (all sale types)
  @IsIn(['CASH', 'BANK_TRANSFER', 'QR_EWALLET'], { message: 'กรุณาระบุวิธีชำระเงิน' })
  @IsOptional()
  paymentMethod?: string;

  @IsNumber({}, { message: 'กรุณาระบุจำนวนเงินที่รับ' })
  @IsOptional()
  @Type(() => Number)
  amountReceived?: number;

  /**
   * ช่องรับเงิน (สเปค 2026-09-20-shop-tenders-daily-cash): บิลเดียวจ่ายผสมได้ โอน/QR บังคับเลขอ้างอิง.
   * ไม่ส่ง = caller แบบเดิม → ระบบสร้างบรรทัดเดียวจาก paymentMethod (+downPaymentReference) แล้วผ่านกติกาเดียวกัน.
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_TENDERS)
  @ValidateNested({ each: true })
  @Type(() => TenderInputDto)
  tenders?: TenderInputDto[];

  // Down payment (for INSTALLMENT and EXTERNAL_FINANCE)
  @IsNumber({}, { message: 'กรุณาระบุเงินดาวน์' })
  @IsOptional()
  @Type(() => Number)
  downPayment?: number;

  // Contract number (for INSTALLMENT and EXTERNAL_FINANCE)
  @IsString({ message: 'กรุณาระบุเลขสัญญา' })
  @IsOptional()
  contractNumber?: string;

  // Installment fields
  @IsString({ message: 'กรุณาระบุประเภทแผน' })
  @IsOptional()
  planType?: string = 'STORE_DIRECT';

  @IsNumber({}, { message: 'กรุณาระบุจำนวนงวด' })
  @IsOptional()
  @Type(() => Number)
  totalMonths?: number;

  @IsNumber({}, { message: 'กรุณาระบุอัตราดอกเบี้ย' })
  @IsOptional()
  @Type(() => Number)
  interestRate?: number;

  // Payment due day (1-31) for custom salary-based due dates
  @IsInt({ message: 'กรุณาระบุวันครบกำหนดชำระ' })
  @Min(1, { message: 'วันครบกำหนดต้องไม่น้อยกว่า 1' })
  @Max(31, { message: 'วันครบกำหนดต้องไม่เกิน 31' })
  @IsOptional()
  @Type(() => Number)
  paymentDueDay?: number;

  // External finance fields
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(80)
  gfinDownPct?: number;

  /** เงินดาวน์ GFIN ที่ลูกค้าวางเป็นบาท — ส่งมาแล้วชนะ gfinDownPct (server คิดยอดเอง) */
  @IsOptional()
  @IsNumber({}, { message: 'กรุณาระบุเงินดาวน์ให้ถูกต้อง' })
  @Min(0, { message: 'กรุณาระบุเงินดาวน์ให้ถูกต้อง' })
  gfinDownAmount?: number;

  /** Preview total used only for stale-quote detection; the server calculates the money. */
  @IsOptional()
  @IsNumber()
  @Min(0)
  gfinExpectedTransfer?: number;

  @IsString({ message: 'กรุณาระบุบริษัทไฟแนนซ์' })
  @IsOptional()
  financeCompany?: string;

  @IsString({ message: 'กรุณาระบุเลขอ้างอิงไฟแนนซ์' })
  @IsOptional()
  financeRefNumber?: string;

  @IsNumber({}, { message: 'กรุณาระบุจำนวนเงินไฟแนนซ์' })
  @IsOptional()
  @Type(() => Number)
  financeAmount?: number;

  // Bundle / freebie product IDs — หมวดอุปกรณ์เสริมเท่านั้น (ตรวจใน SaleWriterService.markBundleProductsSold)
  @IsArray({ message: 'กรุณาระบุรายการสินค้าแถม' })
  @IsString({ each: true, message: 'รหัสสินค้าแถมต้องเป็นข้อความ' })
  @IsOptional()
  bundleProductIds?: string[];

  @IsString({ message: 'กรุณาระบุหมายเหตุเป็นข้อความ' })
  @IsOptional()
  notes?: string;
}
