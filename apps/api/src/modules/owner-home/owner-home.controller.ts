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
  @IsOptional() @IsIn(['SUPPLIER', 'TRADE_IN', 'TRANSFER']) source?: string;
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

@Controller('owner-home')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('OWNER')
export class OwnerHomeController {
  constructor(
    private readonly shop: OwnerShopService,
    private readonly money: OwnerMoneyService,
    private readonly units: OwnerIntakeService,
  ) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  async summary(@CurrentUser() user: OwnerActor): Promise<OwnerHomeResponse> {
    const companies = ownerCompanies(user);
    const now = new Date();
    const hasShop = companies.includes('SHOP');
    const hasFinance = companies.includes('FINANCE');
    const [shop, intake, finance, financeWork, profit] = await Promise.all([
      hasShop ? readSection('SHOP', () => this.shop.read(user.id, hasFinance, now)) : undefined,
      hasShop ? readSection('เครื่องรับเข้า', () => this.units.read(now)) : undefined,
      hasFinance ? readSection('FINANCE', () => this.money.finance(now)) : undefined,
      hasFinance ? readSection('นัดชำระ', () => this.shop.financeWork(now)) : undefined,
      readSection('ผลประกอบการ', () => this.money.profit(now, companies, 1)),
    ]);
    return {
      asOf: now.toISOString(),
      companies,
      ...(shop && { shop }),
      ...(intake && { intake }),
      ...(finance && { finance }),
      ...(financeWork && { financeWork }),
      profit,
    };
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
    return readSection('แนวโน้มกำไร', () => this.money.profit(cutoff(query), companies, 6));
  }

  @Get('intake')
  @Header('Cache-Control', 'private, no-store')
  intake(@CurrentUser() user: OwnerActor, @Query() query: OwnerIntakeQuery) {
    if (!ownerCompanies(user).includes('SHOP'))
      throw new ForbiddenException('ไม่มีสิทธิ์เข้าถึง SHOP');
    return this.units.read(new Date(), query);
  }
}
