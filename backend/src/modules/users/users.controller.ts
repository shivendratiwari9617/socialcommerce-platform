import {
  Controller, Get, Patch, Post, Param, Body, UseGuards, Req,
  UploadedFile, UseInterceptors, Ip, ParseUUIDPipe,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiConsumes } from '@nestjs/swagger';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UsersService } from './users.service';
import { UpdateProfileDto } from './dto/update-profile.dto';

@ApiTags('Users')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get current user profile' })
  getMe(@Req() req: any) {
    return req.user;
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get user profile by ID' })
  async getUser(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    const user = await this.usersService.findById(id);
    return this.usersService.getProfileView(user, req.user.id);
  }

  @Get('username/:username')
  @ApiOperation({ summary: 'Get user profile by username' })
  async getUserByUsername(@Param('username') username: string, @Req() req: any) {
    const user = await this.usersService.findByUsername(username);
    return this.usersService.getProfileView(user, req.user.id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update profile' })
  updateProfile(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProfileDto,
    @Req() req: any,
    @Ip() ip: string,
  ) {
    return this.usersService.updateProfile(id, dto, req.user.id, ip);
  }

  @Post(':id/avatar')
  @ApiOperation({ summary: 'Upload avatar image' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  uploadAvatar(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File,
    @Req() req: any,
    @Ip() ip: string,
  ) {
    return this.usersService.uploadAvatar(id, file, req.user.id, ip);
  }

  @Post(':id/cover')
  @ApiOperation({ summary: 'Upload cover image' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  uploadCover(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File,
    @Req() req: any,
    @Ip() ip: string,
  ) {
    return this.usersService.uploadCover(id, file, req.user.id, ip);
  }

  @Get(':id/suggested')
  @ApiOperation({ summary: 'Get suggested users to follow' })
  getSuggested(@Req() req: any) {
    return this.usersService.getSuggestedUsers(req.user.id);
  }
}
