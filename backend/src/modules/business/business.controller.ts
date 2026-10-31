import {
  Controller, Post, Get, Patch, Delete, Param, Body, UseGuards, Req, Ip, Query,
  UploadedFiles, UseInterceptors, ParseUUIDPipe,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiConsumes } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { BusinessService } from './business.service';
import { PaginationDto } from '../../common/pagination/pagination.dto';
import { CreateBusinessDto, UpdateBusinessDto, CreateProductDto, UpdateProductDto } from '../commerce/dto/commerce.dto';

@ApiTags('Business')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('business')
export class BusinessController {
  constructor(private readonly businessService: BusinessService) {}

  @Post('profile')
  @ApiOperation({ summary: 'Create a business profile' })
  createProfile(@Body() dto: CreateBusinessDto, @Req() req: any, @Ip() ip: string) {
    return this.businessService.createBusinessProfile(req.user.id, dto, ip);
  }

  @Get('profile/me')
  @ApiOperation({ summary: 'Get own business profile' })
  getMyProfile(@Req() req: any) {
    return this.businessService.getByUserId(req.user.id);
  }

  @Get('profile/:id')
  @ApiOperation({ summary: 'Get business profile by ID' })
  getProfile(@Param('id', ParseUUIDPipe) id: string) {
    return this.businessService.getById(id);
  }

  @Patch('profile/:id')
  @ApiOperation({ summary: 'Update a business profile' })
  updateProfile(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBusinessDto, @Req() req: any, @Ip() ip: string) {
    return this.businessService.updateBusinessProfile(id, req.user.id, dto, ip);
  }

  @Post('profile/:id/products')
  @ApiOperation({ summary: 'Create a product listing' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FilesInterceptor('images', 10, { limits: { fileSize: 20 * 1024 * 1024 } }))
  createProduct(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateProductDto,
    @UploadedFiles() images: Express.Multer.File[],
    @Req() req: any,
    @Ip() ip: string,
  ) {
    return this.businessService.createProduct(id, req.user.id, dto, images || [], ip);
  }

  @Get('profile/:id/products')
  @ApiOperation({ summary: 'Get products for a business (storefront)' })
  getProducts(@Param('id', ParseUUIDPipe) id: string, @Query() pagination: PaginationDto) {
    return this.businessService.getProducts(id, pagination);
  }

  @Get('profile/:id/products/manage')
  @ApiOperation({ summary: 'Seller view of all non-archived products (owner only)' })
  getProductsForOwner(@Param('id', ParseUUIDPipe) id: string, @Query() pagination: PaginationDto, @Req() req: any) {
    return this.businessService.getProductsForOwner(id, req.user.id, pagination);
  }

  @Get('products/:id')
  @ApiOperation({ summary: 'Get a single product' })
  getProduct(@Param('id', ParseUUIDPipe) id: string) {
    return this.businessService.getProductById(id);
  }

  @Patch('products/:id')
  @ApiOperation({ summary: 'Update a product (owner only)' })
  updateProduct(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProductDto, @Req() req: any, @Ip() ip: string) {
    return this.businessService.updateProduct(id, req.user.id, dto, ip);
  }

  @Delete('products/:id')
  @ApiOperation({ summary: 'Archive a product (owner only)' })
  async archiveProduct(@Param('id', ParseUUIDPipe) id: string, @Req() req: any, @Ip() ip: string) {
    await this.businessService.archiveProduct(id, req.user.id, ip);
    return { archived: true };
  }
}
