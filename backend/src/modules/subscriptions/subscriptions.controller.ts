import { Controller, Get, Post, Delete, Patch, Body, UseGuards, Req, Ip, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../../database/entities/user.entity';
import { SubscriptionsService } from './subscriptions.service';
import { UpdateProfileExtrasDto } from './dto/profile-extras.dto';

@ApiTags('Subscriptions')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('subscriptions')
export class SubscriptionsController {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  @Get('plans')
  @ApiOperation({ summary: 'Available plans, price and perks' })
  plans() {
    return this.subscriptions.getPlans();
  }

  @Get('me')
  @ApiOperation({ summary: 'Your Pro status, subscription and profile customisation' })
  me(@Req() req: any) {
    return this.subscriptions.getStatus(req.user.id);
  }

  @Post('pro')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Subscribe to Pro, or resume a cancelled subscription' })
  subscribe(@Req() req: any, @Ip() ip: string) {
    return this.subscriptions.subscribe(req.user.id, ip);
  }

  @Delete('pro')
  @ApiOperation({ summary: 'Stop auto-renewal; Pro stays active until the period ends' })
  cancel(@Req() req: any, @Ip() ip: string) {
    return this.subscriptions.cancel(req.user.id, ip);
  }

  @Patch('profile')
  @ApiOperation({ summary: 'Set profile theme and link-in-bio (Pro)' })
  updateProfile(@Body() dto: UpdateProfileExtrasDto, @Req() req: any, @Ip() ip: string) {
    return this.subscriptions.updateProfileExtras(req.user.id, dto, ip);
  }

  @Post('admin/run-renewals')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Run the renewal job now (admin only)' })
  runRenewals() {
    return this.subscriptions.renewDue();
  }
}
