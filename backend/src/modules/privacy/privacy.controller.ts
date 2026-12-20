import { Controller, Get, Delete, Body, Req, Res, Ip, UseGuards, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PrivacyService } from './privacy.service';
import { DeleteAccountDto } from './dto/privacy.dto';

@ApiTags('Privacy')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('privacy')
export class PrivacyController {
  constructor(private readonly privacy: PrivacyService) {}

  @Get('export')
  @ApiOperation({ summary: 'Download all your data as a JSON file' })
  async export(@Req() req: any, @Res() res: Response, @Ip() ip: string) {
    const data = await this.privacy.exportData(req.user.id, ip);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="my-data-${new Date().toISOString().slice(0, 10)}.json"`);
    res.send(JSON.stringify(data, null, 2));
  }

  @Delete('account')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Close your account and erase your personal data (needs your password and the word DELETE)' })
  deleteAccount(@Body() dto: DeleteAccountDto, @Req() req: any, @Ip() ip: string) {
    return this.privacy.deleteAccount(req.user.id, dto.password, ip);
  }
}
