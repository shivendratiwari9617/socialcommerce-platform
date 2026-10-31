import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, Profile } from 'passport-google-oauth20';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(private readonly config: ConfigService) {
    super({
      clientID: config.get<string>('GOOGLE_CLIENT_ID') || 'GOOGLE_OAUTH_NOT_CONFIGURED',
      clientSecret: config.get<string>('GOOGLE_CLIENT_SECRET') || 'not_configured',
      callbackURL: config.get<string>('GOOGLE_CALLBACK_URL', 'http://localhost:4000/auth/google/callback'),
      scope: ['email', 'profile'],
    });
  }

  async validate(_accessToken: string, _refreshToken: string, profile: Profile) {
    const email = profile.emails?.[0]?.value ?? null;
    return {
      id: profile.id,
      email,
      displayName: profile.displayName,
      photo: profile.photos?.[0]?.value ?? null,
    };
  }
}
