import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig, SqlMode } from './config.types.js';

@Injectable()
export class AppConfigService {
  constructor(private readonly configService: ConfigService) {}

  getConfig(): AppConfig {
    const sqlMode = this.readSqlMode(this.configService.get<string>('sqlMode', 'FULL'));

    return {
      host: this.configService.get<string>('mcp.host', '0.0.0.0'),
      port: this.configService.get<number>('mcp.port', 8787),
      path: this.normalizePath(this.configService.get<string>('mcp.path', '/mcp')),
      serverName: this.configService.get<string>('mcp.serverName', 'sql-mcp'),
      serverVersion: this.configService.get<string>('mcp.serverVersion', '2.0.0'),
      sqlMode,
      database: {
        host: this.configService.get<string>('database.host', '127.0.0.1'),
        port: this.configService.get<number>('database.port', 3306),
      },
    };
  }

  private normalizePath(value: string): string {
    return value.startsWith('/') ? value : `/${value}`;
  }

  private readSqlMode(value: string): SqlMode {
    const mode = value.toUpperCase();
    if (mode === 'SAFE' || mode === 'WRITE' || mode === 'FULL') {
      return mode;
    }

    return 'FULL';
  }
}
