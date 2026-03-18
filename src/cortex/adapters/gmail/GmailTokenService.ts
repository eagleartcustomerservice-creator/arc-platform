import fs from 'node:fs/promises';
import path from 'node:path';

type TokenFile = {
  access_token: string;
  refresh_token?: string;
  scope?: string;
  token_type?: string;
  expiry_date?: number;
};

export interface GmailTokenServiceConfig {
  clientId: string;
  clientSecret: string;
  tokenPath: string;
}

export class GmailTokenService {
  constructor(private readonly cfg: GmailTokenServiceConfig) {}

  configStatus(): { configured: boolean; missing: string[] } {
    const missing: string[] = [];
    if (!this.cfg.clientId?.trim()) missing.push('GMAIL_OAUTH_CLIENT_ID');
    if (!this.cfg.clientSecret?.trim()) missing.push('GMAIL_OAUTH_CLIENT_SECRET');
    if (!this.cfg.tokenPath?.trim()) missing.push('GMAIL_OAUTH_TOKEN_PATH');
    return {
      configured: missing.length === 0,
      missing,
    };
  }

  isConfigured(): boolean {
    return this.configStatus().configured;
  }

  private async readTokenFile(): Promise<TokenFile> {
    const raw = await fs.readFile(this.cfg.tokenPath, 'utf8');
    return JSON.parse(raw) as TokenFile;
  }

  private async writeTokenFile(tok: TokenFile): Promise<void> {
    const dir = path.dirname(this.cfg.tokenPath);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(this.cfg.tokenPath, JSON.stringify(tok, null, 2), 'utf8');
  }

  private isExpired(tok: TokenFile): boolean {
    const exp = tok.expiry_date ?? 0;
    return Date.now() > exp - 60_000;
  }

  async getAccessToken(): Promise<string> {
    const tok = await this.readTokenFile();
    if (tok.access_token && !this.isExpired(tok)) return tok.access_token;
    if (!tok.refresh_token) throw new Error('GMAIL_NO_REFRESH_TOKEN');

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.cfg.clientId,
        client_secret: this.cfg.clientSecret,
        refresh_token: tok.refresh_token,
        grant_type: 'refresh_token',
      }),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`GMAIL_TOKEN_REFRESH_FAILED_${res.status}: ${txt}`);
    }

    const data = (await res.json()) as {
      access_token: string;
      expires_in: number;
      scope?: string;
      token_type?: string;
    };

    const updated: TokenFile = {
      ...tok,
      access_token: data.access_token,
      token_type: data.token_type,
      scope: data.scope ?? tok.scope,
      expiry_date: Date.now() + data.expires_in * 1000,
    };

    await this.writeTokenFile(updated);
    return updated.access_token;
  }
}

