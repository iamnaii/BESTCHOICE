import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { inventoryReadBranch } from '../auth/branch-access.util';
import { currentDomainAccess } from '../employee-access/access-execution-context';
import { isStockInventoryScope } from '@installment/shared';
import { BadRequestException, Controller, Get, Post, Patch, Delete, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { ReorderPointsService } from './reorder-points.service';
import { CreateReorderPointDto, UpdateReorderPointDto } from './dto/reorder-point.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { BranchGuard } from '../auth/guards/branch.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@ApiTags('Products')
@ApiBearerAuth('JWT')
@Controller('reorder-points')
@UseGuards(JwtAuthGuard, RolesGuard, BranchGuard)
export class ReorderPointsController {
  constructor(private service: ReorderPointsService) {}

  @Get()
  @Roles('OWNER', 'BRANCH_MANAGER')
  findAll(
    @Query('branchId') branchId?: string,
    @Query('isActive') isActive?: string,
    @Query('category') category?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('inventoryScope') inventoryScope?: string,
    @CurrentUser() actor?: {role:string;branchId?:string|null},
  ) {
    branchId=inventoryReadBranch(branchId,actor,!!currentDomainAccess());
    if (inventoryScope !== undefined && !isStockInventoryScope(inventoryScope)) throw new BadRequestException('หมวดสินค้าไม่ถูกต้อง');
    return this.service.findAll({
      inventoryScope,
      branchId,
      isActive: isActive !== undefined ? isActive === 'true' : undefined,
      category,
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  @Get('low-stock')
  @Roles('OWNER', 'BRANCH_MANAGER')
  getLowStockDashboard(
    @Query('branchId') branchId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('inventoryScope') inventoryScope?: string,
    @CurrentUser() actor?: {role:string;branchId?:string|null},
  ) {
    branchId=inventoryReadBranch(branchId,actor,!!currentDomainAccess());
    if (inventoryScope !== undefined && !isStockInventoryScope(inventoryScope))
      throw new BadRequestException('หมวดสินค้าไม่ถูกต้อง');
    const parsedPage = page ? parseInt(page, 10) : undefined;
    const parsedLimit = limit ? Math.min(parseInt(limit, 10), 200) : undefined;
    return this.service.getLowStockDashboard(
      branchId,
      parsedPage && !isNaN(parsedPage) ? parsedPage : undefined,
      parsedLimit && !isNaN(parsedLimit) ? parsedLimit : undefined,
      inventoryScope,
      actor,
    );
  }

  @Get('alerts')
  @Roles('OWNER', 'BRANCH_MANAGER')
  getAlerts(
    @Query('status') status?: string,
    @Query('branchId') branchId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('inventoryScope') inventoryScope?: string,
    @CurrentUser() actor?: {role:string;branchId?:string|null},
  ) {
    branchId=inventoryReadBranch(branchId,actor,!!currentDomainAccess());
    if (inventoryScope !== undefined && !isStockInventoryScope(inventoryScope)) throw new BadRequestException('หมวดสินค้าไม่ถูกต้อง');
    return this.service.getAllAlerts({
      inventoryScope,
      status, branchId,
      page: page ? parseInt(page) : undefined,
      limit: limit ? parseInt(limit) : undefined,
    });
  }

  @Get('alerts/active')
  @Roles('OWNER', 'BRANCH_MANAGER')
  getActiveAlerts(
    @Query('branchId') branchId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedPage = page ? parseInt(page, 10) : undefined;
    const parsedLimit = limit ? Math.min(parseInt(limit, 10), 200) : undefined;
    return this.service.getActiveAlerts(
      branchId,
      parsedPage && !isNaN(parsedPage) ? parsedPage : undefined,
      parsedLimit && !isNaN(parsedLimit) ? parsedLimit : undefined,
    );
  }

  @Post('check-stock')
  @Roles('OWNER')
  checkStockLevels() {
    return this.service.checkStockLevels();
  }

  @Post('alerts/:alertId/resolve')
  @Roles('OWNER', 'BRANCH_MANAGER')
  resolveAlert(
    @Param('alertId') alertId: string,
    @Body('poId') poId?: string,
  ) {
    return this.service.resolveAlert(alertId, poId);
  }

  @Get(':id')
  @Roles('OWNER', 'BRANCH_MANAGER')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Post()
  @Roles('OWNER', 'BRANCH_MANAGER')
  create(@Body() dto: CreateReorderPointDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @Roles('OWNER', 'BRANCH_MANAGER')
  update(@Param('id') id: string, @Body() dto: UpdateReorderPointDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @Roles('OWNER')
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
