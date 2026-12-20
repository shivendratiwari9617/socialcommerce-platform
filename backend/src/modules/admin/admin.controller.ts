import { Controller, Get, Post, Put, Patch, Param, Body, Query, Req, Ip, UseGuards, ParseUUIDPipe, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../../database/entities/user.entity';
import { AdminService } from './admin.service';
import { AdminUsersQueryDto, SuspendDto, RoleDto, FlagDto, AuditQueryDto } from './dto/admin.dto';

@ApiTags('Admin')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('users')
  @ApiOperation({ summary: 'Search and filter accounts' })
  users(@Query() q: AdminUsersQueryDto) {
    return this.admin.listUsers(q);
  }

  @Get('users/:id')
  @ApiOperation({ summary: 'One account with activity counts' })
  user(@Param('id', ParseUUIDPipe) id: string) {
    return this.admin.getUser(id);
  }

  @Post('users/:id/suspend')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Suspend an account (signs the person out; needs a reason, which is audited)' })
  suspend(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SuspendDto, @Req() req: any, @Ip() ip: string) {
    return this.admin.suspend(req.user.id, id, dto.reason, ip);
  }

  @Post('users/:id/reactivate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Lift a suspension' })
  reactivate(@Param('id', ParseUUIDPipe) id: string, @Req() req: any, @Ip() ip: string) {
    return this.admin.reactivate(req.user.id, id, ip);
  }

  @Patch('users/:id/role')
  @ApiOperation({ summary: 'Change an account role' })
  role(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RoleDto, @Req() req: any, @Ip() ip: string) {
    return this.admin.setRole(req.user.id, id, dto.role, ip);
  }

  @Get('flags')
  @ApiOperation({ summary: 'Feature switches and their state' })
  flags() {
    return this.admin.listFlags();
  }

  @Put('flags/:key')
  @ApiOperation({ summary: 'Turn a feature on or off for everyone (a kill switch)' })
  setFlag(@Param('key') key: string, @Body() dto: FlagDto, @Req() req: any, @Ip() ip: string) {
    return this.admin.setFlag(req.user.id, key, dto.enabled, dto.note, ip);
  }

  @Get('audit')
  @ApiOperation({ summary: 'Recent audit log entries' })
  audit(@Query() q: AuditQueryDto) {
    return this.admin.auditTrail(q);
  }
}
