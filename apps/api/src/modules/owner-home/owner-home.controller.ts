import { Controller, ForbiddenException, Get, Header, Query, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsISO8601,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { type Company, type OwnerHomeResponse } from '@installment/shared';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { OwnerShopService } from './owner-shop.service';
import { OwnerMoneyService } from './owner-money.service';
import { OwnerIntakeService } from './owner-intake.service';
import { OwnerLegacyService, ownerHistoryAllowed } from './owner-legacy.service';
import { historyPeriods, mergeLegacyHistory, withLegacyProfit } from './owner-legacy-history';
import { TOOLTIFY_CUTOVER_AT } from '../imported-sales/tooltify-cutover';
import { ownerPeriods, ownerProfitMonths } from './owner-device-periods';
import { readSection } from './owner-section';

type OwnerActor = { id: string; role: string; accessibleCompanies: readonly string[] };

export class OwnerCutoffQuery {
  @IsOptional() @IsISO8601({ strict: true }) asOf?: string;
}

function cutoff(query: OwnerCutoffQuery) {
  return new Date(Math.min(Date.now(), query.asOf ? Date.parse(query.asOf) : Date.now()));
}

export class OwnerIntakeQuery extends OwnerCutoffQuery {
  @IsOptional() @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) date?: string;
  @IsOptional() @IsIn(['PHONE', 'TABLET', 'UNKNOWN']) category?: string;
  @IsOptional() @IsString() @MaxLength(128) branchId?: string;
  @IsOptional()
  @IsIn(['SUPPLIER', 'TRADE_IN', 'TRANSFER', 'DIRECT_STOCK', 'TOOLTIFY_HISTORY'])
  source?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000000) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

// JwtStrategy already resolves legacy vs managed company access, including role defaults.
function ownerCompanies(user: OwnerActor): Company[] {
  if (user.role !== 'OWNER') throw new ForbiddenException('เฉพาะเจ้าของเท่านั้น');
  const companies = (['SHOP', 'FINANCE'] as const).filter((company) =>
    user.accessibleCompanies.includes(company),
  );
  if (!companies.length) throw new ForbiddenException('ไม่มีสิทธิ์เข้าถึงบริษัท');
  return companies;
}

function isoRange({ start, end }: { start: Date; end: Date }) {
  return { start: start.toISOString(), end: end.toISOString() };
}

@Controller('owner-home')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('OWNER')
export class OwnerHomeController {
  constructor(
    private readonly shop: OwnerShopService,
    private readonly money: OwnerMoneyService,
    private readonly units: OwnerIntakeService,
    private readonly legacy: OwnerLegacyService,
  ) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  async summary(@CurrentUser() user: OwnerActor): Promise<OwnerHomeResponse> {
    const companies = ownerCompanies(user);
    const now = new Date();
    const hasShop = companies.includes('SHOP');
    const hasFinance = companies.includes('FINANCE');
    const periods = ownerPeriods(now);
    // Tooltify history is SHOP history before the cutover; read only for windows that start before it.
    const before = historyPeriods(periods, TOOLTIFY_CUTOVER_AT);
    const history = hasShop && before.length > 0 && ownerHistoryAllowed(user.role);
    const historyUntil = history ? TOOLTIFY_CUTOVER_AT : undefined;
    const [shop, intake, sold, received, finance, financeWork, profit, legacy] = await Promise.all([
      hasShop ? readSection('SHOP', () => this.shop.read(user.id, hasFinance, now)) : undefined,
      // Today's intake list is after the cutover: native only.
      hasShop ? readSection('เครื่องรับเข้า', () => this.units.read(now)) : undefined,
      hasShop ? readSection('จำนวนเครื่องขาย', () => this.shop.soldDevices(periods)) : undefined,
      hasShop
        ? readSection('จำนวนเครื่องรับเข้า', () =>
            this.units.receivedDevices(periods, historyUntil),
          )
        : undefined,
      hasFinance ? readSection('FINANCE', () => this.money.finance(now)) : undefined,
      hasFinance ? readSection('นัดชำระ', () => this.shop.financeWork(now)) : undefined,
      readSection('ผลประกอบการ', () => this.money.profit(now, companies, 1)),
      history
        ? readSection('ยอดขายระบบเก่า', () => this.legacy.periods(periods, TOOLTIFY_CUTOVER_AT))
        : undefined,
    ]);
    return mergeLegacyHistory(
      {
        asOf: now.toISOString(),
        companies,
        ...(sold &&
          received && {
            devices: {
              periods: {
                today: isoRange(periods.today),
                monthToDate: isoRange(periods.monthToDate),
                previousToDate: isoRange(periods.previousToDate),
                previousMonth: isoRange(periods.previousMonth),
              },
              sold,
              received,
            },
          }),
        ...(shop && { shop }),
        ...(intake && { intake }),
        ...(finance && { finance }),
        ...(financeWork && { financeWork }),
        profit,
      },
      legacy,
      before,
    );
  }

  @Get('banks')
  @Header('Cache-Control', 'private, no-store')
  banks(@CurrentUser() user: OwnerActor, @Query() query: OwnerCutoffQuery) {
    const companies = ownerCompanies(user);
    return readSection('ธนาคาร', () => this.money.banks(cutoff(query), companies));
  }

  @Get('profit')
  @Header('Cache-Control', 'private, no-store')
  profit(@CurrentUser() user: OwnerActor, @Query() query: OwnerCutoffQuery) {
    const companies = ownerCompanies(user);
    const at = cutoff(query);
    const months = ownerProfitMonths(at, 6);
    const history =
      companies.includes('SHOP') &&
      +months[0].start < +TOOLTIFY_CUTOVER_AT &&
      ownerHistoryAllowed(user.role);
    return readSection('แนวโน้มกำไร', async () => {
      const [report, monthly] = await Promise.all([
        this.money.profit(at, companies, 6),
        history ? this.legacy.monthlyProfit(months, TOOLTIFY_CUTOVER_AT) : undefined,
      ]);
      return monthly ? withLegacyProfit(report, monthly) : report;
    });
  }

  @Get('intake')
  @Header('Cache-Control', 'private, no-store')
  intake(@CurrentUser() user: OwnerActor, @Query() query: OwnerIntakeQuery) {
    if (!ownerCompanies(user).includes('SHOP'))
      throw new ForbiddenException('ไม่มีสิทธิ์เข้าถึง SHOP');
    return this.units.read(
      new Date(),
      query,
      undefined,
      ownerHistoryAllowed(user.role) ? TOOLTIFY_CUTOVER_AT : undefined,
    );
  }
}
