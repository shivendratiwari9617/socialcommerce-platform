import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { MarketInsightsService } from './market-insights.service';

// Accepts "X-API-Key: smi_..." and sets req.user to the key's owner
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly service: MarketInsightsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const header = req.headers['x-api-key'];
    req.user = await this.service.authenticateKey(Array.isArray(header) ? header[0] : header);
    return true;
  }
}
