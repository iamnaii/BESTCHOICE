import { Controller, Get, Post, Delete, Param, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { ProductPhotosService } from './product-photos.service';
import { UploadProductPhotoDto } from './dto/product-photo.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

@ApiTags('Products')
@ApiBearerAuth('JWT')
@Controller('products/:productId/photos')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProductPhotosController {
  constructor(private productPhotosService: ProductPhotosService) {}

  @Get()
  getPhotos(@Param('productId') productId: string) {
    return this.productPhotosService.getPhotos(productId);
  }

  @Post('upload')
  @Roles('OWNER', 'BRANCH_MANAGER', 'SALES')
  uploadPhoto(
    @Param('productId') productId: string,
    @Body() dto: UploadProductPhotoDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.productPhotosService.uploadPhoto(productId, dto.angle, dto.photo, user.id);
  }

  @Delete(':angle')
  @Roles('OWNER', 'BRANCH_MANAGER')
  deletePhoto(
    @Param('productId') productId: string,
    @Param('angle') angle: string,
    @CurrentUser() user?: { id: string },
  ) {
    return this.productPhotosService.deletePhoto(productId, angle, user?.id);
  }

  @Post('complete')
  @Roles('OWNER', 'BRANCH_MANAGER', 'SALES')
  completePhotos(
    @Param('productId') productId: string,
    @CurrentUser() user: { id: string },
  ) {
    // userId ส่งเข้าไปเพื่อให้ AuditLog ของการเข้าคลัง (PHOTO_PENDING → IN_STOCK) มีคนกด
    return this.productPhotosService.completePhotos(productId, user.id);
  }
}
