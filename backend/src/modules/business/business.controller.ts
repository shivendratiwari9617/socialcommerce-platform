import {
  Controller, Post, Get, Patch, Param, Body, UseGuards, Req, Ip, Query,
  UploadedFiles, UseInterceptors, ParseUUIDPipe,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiConsumes } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { BusinessService } from './business.service';
import { PaginationDto } from '../../common/pagination/pagination.dto';

@ApiTags('Business')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('business')
export class BusinessController {
  constructor(private readonly businessService: BusinessService) {}

  @Post('profile')
  @ApiOperation({ summary: 'Create a business profile' })
  createProfile(@Body() dto: any, @Req() req: any, @Ip() ip: string) {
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
  updateProfile(@Param('id', ParseUUIDPipe) id: string, @Body() dto: any, @Req() req: any, @Ip() ip: string) {
    return this.businessService.updateBusinessProfile(id, req.user.id, dto, ip);
  }

  @Post('profile/:id/products')
  @ApiOperation({ summary: 'Create a product listing' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FilesInterceptor('images', 10, { limits: { fileSize: 20 * 1024 * 1024 } }))
  createProduct(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: any,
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

  @Get('products/:id')
  @ApiOperation({ summary: 'Get a single product' })
  getProduct(@Param('id', ParseUUIDPipe) id: string) {
    return this.businessService.getProductById(id);
  }
}
