import { IsNumber, IsOptional, IsUUID, Max, Min } from 'class-validator';

export class GfinSaleQuoteDto {
  @IsUUID() productId: string;
  @IsUUID() branchId: string;
  @IsNumber() @Min(0.01) netAmount: number;
  @IsOptional() @IsNumber() @Min(0) @Max(80) downPct?: number;
}
