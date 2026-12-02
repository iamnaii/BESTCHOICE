import { Controller, ForbiddenException, Get, OnModuleInit, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { BranchGuard } from '../auth/guards/branch.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { canAccess, hasCompanyAccess } from '@installment/shared';
import { ACCESS_BOUNDARIES } from '../employee-access/access-policy.registry';
import { canSeeCost, redactShopHome } from '../products/cost-visibility.util';
import { ShopHomeService, type ShopHomeActor } from './shop-home.service';

/**
 * หน้าหลักหน้าร้าน — endpoint เดียวสำหรับหน้า `/` ในโซนหน้าร้าน.
 * อยู่นอก `/dashboard/*` โดยตั้งใจ: controller นั้นปฏิเสธ SALES ทั้งก้อน แต่หน้านี้ SALES ใช้ได้
 * (ตัดต้นทุน/กำไรด้วย redactShopHome และไม่ส่งแถว PO เพราะ /purchase-orders/summary ไม่เปิดให้ SALES).
 */
@ApiTags('Shop Home')
@ApiBearerAuth('JWT')
@Controller('shop-home')
@UseGuards(JwtAuthGuard, RolesGuard, BranchGuard)
export class ShopHomeController implements OnModuleInit {
  constructor(private readonly shopHome: ShopHomeService) {}

  onModuleInit() {
    ACCESS_BOUNDARIES.set('ShopHomeController.get', async (req) => ({
      kind: 'resource',
      resource: { company: 'SHOP', branchId: req.user.branchId },
    }));
  }

  @Get()
  @Roles('OWNER', 'BRANCH_MANAGER', 'FINANCE_MANAGER', 'ACCOUNTANT', 'SALES')
  @ApiOperation({ summary: 'ข้อมูลหน้าหลักหน้าร้าน: วันนี้ · งานที่ต้องดู · กราฟ 6 เดือน · ขายดี · ค้างสต๊อก' })
  async get(@CurrentUser() user: ShopHomeActor, @Query('branchId') branchId?: string) {
    if (!hasCompanyAccess(user.role, user.accessibleCompanies, 'SHOP') || user.role === 'VIEWER') {
      throw new ForbiddenException('ไม่มีสิทธิ์เข้าถึงหน้าหลักหน้าร้าน');
    }
    const owner = user.role === 'OWNER';
    const effectiveBranch = (owner ? branchId : user.branchId) || undefined;
    if (!owner && !effectiveBranch) throw new ForbiddenException('บัญชีนี้ยังไม่ผูกสาขา');
    if (!owner && branchId && branchId !== effectiveBranch) throw new ForbiddenException('ไม่มีสิทธิ์เข้าถึงสาขานี้');
    const resource = { company: 'SHOP' as const, branchId: effectiveBranch };
    if (user.access?.managed && !canAccess(user.access, 'dashboard.read', resource)) {
      throw new ForbiddenException('ไม่มีสิทธิ์ดูภาพรวมของสาขานี้');
    }

    const full = await this.shopHome.build(user, effectiveBranch);
    const scoped = user.role === 'SALES' || (user.access?.managed && !canAccess(user.access, 'purchase-orders.read', resource))
      ? { ...full, watch: full.watch.filter((w) => w.key !== 'PO_APPROVAL') }
      : full;
    const showCost = canSeeCost(user.role) && (!user.access?.managed || canAccess(user.access, 'sensitive.cost.read', resource));
    return showCost ? scoped : redactShopHome(scoped);
  }
}
