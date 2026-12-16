import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

type SiteverifyBody = {
  success?: unknown;
  action?: unknown;
  hostname?: unknown;
  challenge_ts?: unknown;
  'error-codes'?: unknown;
};

const challengeTtlMs = 300_000;
const challengeFutureSkewMs = 30_000;

@Injectable()
export class TurnstileService {
  constructor(private readonly config: ConfigService) {}

  async assertValid(token: string | undefined, ip: string | undefined, action: string): Promise<void> {
    const secret = this.config.get<string>('TURNSTILE_SECRET_KEY')?.trim();
    const hostnames = this.hostnames();
    if (!secret || !hostnames) {
      throw new ServiceUnavailableException({
        code: 'CAPTCHA_UNAVAILABLE',
        message: 'La vérification de sécurité est indisponible.',
      });
    }
    if (!token || token.length > 2048) {
      throw new BadRequestException({
        code: 'CAPTCHA_REQUIRED',
        message: 'La vérification de sécurité est requise.',
      });
    }
    let response: Response;
    try {
      response = await fetch(VERIFY_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ secret, response: token, ...(ip ? { remoteip: ip } : {}) }).toString(),
        signal: AbortSignal.timeout(5_000),
      });
    } catch {
      throw new ServiceUnavailableException({
        code: 'CAPTCHA_UNAVAILABLE',
        message: 'La vérification de sécurité est indisponible.',
      });
    }
    if (!response.ok) {
      throw new ServiceUnavailableException({
        code: 'CAPTCHA_UNAVAILABLE',
        message: 'La vérification de sécurité est indisponible.',
      });
    }
    const body = (await response.json()) as SiteverifyBody;
    const providerAction = typeof body.action === 'string' ? body.action : '';
    const hostname = typeof body.hostname === 'string' ? body.hostname.toLowerCase() : '';
    const replayed = errorCodes(body['error-codes']).includes('timeout-or-duplicate');
    if (
      body.success !== true
      || replayed
      || providerAction !== action
      || !hostnames.has(hostname)
      || !challengeIsFresh(body.challenge_ts)
    ) {
      throw new BadRequestException({
        code: 'CAPTCHA_FAILED',
        message: 'La vérification de sécurité a échoué.',
      });
    }
  }

  private hostnames(): Set<string> | null {
    const configured = this.config.get<string>('TURNSTILE_ALLOWED_HOSTNAMES');
    const appEnv = this.config.get<string>('APP_ENV');
    const strict = appEnv === 'staging' || appEnv === 'production' || this.config.get<string>('NODE_ENV') === 'production';
    const raw = configured ?? (strict ? '' : 'localhost,127.0.0.1');
    const names = raw.split(',').map((name) => name.trim().toLowerCase()).filter(Boolean);
    if (names.length === 0) return null;
    if (strict && names.some((name) => name === 'localhost' || name === '127.0.0.1' || name === '::1' || name === '0.0.0.0')) {
      return null;
    }
    return new Set(names);
  }
}

function errorCodes(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function challengeIsFresh(value: unknown, now = Date.now()): boolean {
  if (typeof value !== 'string') return false;
  const issued = Date.parse(value);
  if (!Number.isFinite(issued)) return false;
  const age = now - issued;
  return age <= challengeTtlMs && age >= -challengeFutureSkewMs;
}
