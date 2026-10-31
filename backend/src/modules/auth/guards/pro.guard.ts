import { CanActivate, ExecutionContext, HttpException, Injectable } from '@nestjs/common';

export const isProUser = (user?: { proUntil?: Date | string | null }) =>
  !!user?.proUntil && new Date(user.proUntil).getTime() > Date.now();

// Must run after JwtAuthGuard, which loads the user (and so a fresh proUntil) on every request
@Injectable()
export class ProGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const user = context.switchToHttp().getRequest().user;
    if (!isProUser(user)) {
      throw new HttpException({ statusCode: 402, message: 'This feature needs a Pro subscription' }, 402);
    }
    return true;
  }
}
