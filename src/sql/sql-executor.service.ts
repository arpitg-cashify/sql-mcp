import { Injectable } from '@nestjs/common';
import mysql, { type ResultSetHeader, type RowDataPacket } from 'mysql2/promise';
import { AppConfigService } from '../config/app-config.service.js';
import type { SqlMode } from '../config/config.types.js';
import {
  getBlockedSqlReason,
  getSqlCategory,
  isSqlAllowedInMode,
  SQL_MODE_ALLOWED,
} from './sql-mode.js';

export type SqlCredentials = {
  user: string;
  password: string;
};

export type SqlQueryContext = SqlCredentials & {
  database: string;
};

export type SqlDatabaseListResult = {
  success: boolean;
  databases?: string[];
  executionTimeMs: number;
  error?: string;
};

export type SqlExecutionResult = {
  success: boolean;
  rows?: unknown[];
  affectedRows?: number;
  executionTimeMs: number;
  error?: string;
};

function isSelect(sql: string): boolean {
  return /^\s*SELECT\b/i.test(sql);
}

function isResultSetHeader(value: unknown): value is ResultSetHeader {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as { affectedRows?: unknown };
  return typeof candidate.affectedRows === 'number';
}

@Injectable()
export class SqlExecutorService {
  private readonly sqlMode: SqlMode;
  private readonly databaseHost: string;
  private readonly databasePort: number;

  constructor(configService: AppConfigService) {
    const config = configService.getConfig();
    this.sqlMode = config.sqlMode;
    this.databaseHost = config.database.host;
    this.databasePort = config.database.port;
  }

  async listDatabases(credentials: SqlCredentials): Promise<SqlDatabaseListResult> {
    const startedAt = Date.now();

    try {
      const connection = await mysql.createConnection({
        host: this.databaseHost,
        port: this.databasePort,
        user: credentials.user,
        password: credentials.password,
      });

      try {
        const [rows] = await connection.query<RowDataPacket[]>('SHOW DATABASES');
        const databases = rows
          .map((row) => row.Database)
          .filter((name): name is string => typeof name === 'string')
          .sort((left, right) => left.localeCompare(right));

        return {
          success: true,
          databases,
          executionTimeMs: Date.now() - startedAt,
        };
      } finally {
        await connection.end().catch(() => undefined);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        executionTimeMs: Date.now() - startedAt,
        error: message,
      };
    }
  }

  async execute(sql: string, context: SqlQueryContext): Promise<SqlExecutionResult> {
    const startedAt = Date.now();
    const trimmed = sql.trim();

    if (!trimmed) {
      return {
        success: false,
        executionTimeMs: Date.now() - startedAt,
        error: 'SQL must not be empty.',
      };
    }

    const blockedReason = getBlockedSqlReason(trimmed);
    if (blockedReason) {
      return {
        success: false,
        executionTimeMs: Date.now() - startedAt,
        error: blockedReason,
      };
    }

    if (!isSqlAllowedInMode(trimmed, this.sqlMode)) {
      const category = getSqlCategory(trimmed);
      const categoryLabel = category ? `Detected category: ${category}. ` : '';
      return {
        success: false,
        executionTimeMs: Date.now() - startedAt,
        error: `${categoryLabel}Query not allowed in SQL_MODE=${this.sqlMode}. Allowed categories: ${SQL_MODE_ALLOWED[this.sqlMode].join(', ')}.`,
      };
    }

    try {
      const connection = await mysql.createConnection({
        host: this.databaseHost,
        port: this.databasePort,
        user: context.user,
        password: context.password,
        database: context.database,
      });

      try {
        const [result] = await connection.query(trimmed);

        if (isSelect(trimmed)) {
          return {
            success: true,
            rows: Array.isArray(result) ? result : [result],
            executionTimeMs: Date.now() - startedAt,
          };
        }

        return {
          success: true,
          affectedRows: isResultSetHeader(result)
            ? result.affectedRows
            : Array.isArray(result)
              ? result.length
              : undefined,
          executionTimeMs: Date.now() - startedAt,
        };
      } finally {
        await connection.end().catch(() => undefined);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        executionTimeMs: Date.now() - startedAt,
        error: message,
      };
    }
  }
}
