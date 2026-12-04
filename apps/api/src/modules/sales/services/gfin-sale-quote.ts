import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { quoteGfinSale, type GfinDownSelection } from '@installment/shared';
import { loadGfinSettings } from '../../gfin-config/gfin-settings.util';
import { assertSaleProductEligible, type SaleProductActor } from './sale-product-policy';
import type { GfinSaleQuoteDto } from '../dto/gfin-sale-quote.dto';

export async function gfinSaleQuote(
  tx: Prisma.TransactionClient,
  product: Parameters<typeof quoteGfinSale>[1],
  netAmount: number,
  down?: { pct?: number; amount?: number },
) {
  const settings = await loadGfinSettings(tx);
  const mappings = await tx.gfinModelMapping.findMany({ where: { deletedAt: null, isActive: true } });
  const rules = await tx.gfinOverpriceRule.findMany({ where: { deletedAt: null, isActive: true } });
  const factors = await tx.gfinRateFactor.findMany({ where: { deletedAt: null, isActive: true } });
  const result = quoteGfinSale({
    settings,
    mappings: mappings.map(m => ({ ...m, maxPrice: m.maxPrice.toString() })),
    rules: rules.map(r => ({ ...r, allowance: r.allowance.toString() })),
    factors: factors.map(f => ({ ...f, factor: f.factor.toString(), feePerInstallment: f.feePerInstallment.toString() })),
  }, product, netAmount, toSelection(down));
  if (!result.available) throw new BadRequestException(result.reason);
  return result;
}

export async function previewGfinSale(tx: Prisma.TransactionClient, dto: GfinSaleQuoteDto, actor: SaleProductActor) {
  const product = await tx.product.findFirst({ where: { id: dto.productId, deletedAt: null } });
  if (!product) throw new NotFoundException('ไม่พบสินค้า');
  assertSaleProductEligible(product, dto.branchId, actor);
  return gfinSaleQuote(tx, product, dto.netAmount, { pct: dto.downPct, amount: dto.downAmount });
}

/** เงินดาวน์เป็นบาทชนะเปอร์เซ็นต์ (หน้าขายส่งอย่างใดอย่างหนึ่ง) */
function toSelection(down?: { pct?: number; amount?: number }): GfinDownSelection | undefined {
  if (down?.amount != null) return { amount: down.amount };
  return down?.pct ?? undefined;
}
