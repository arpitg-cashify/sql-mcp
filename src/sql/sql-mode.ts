import type { SqlMode } from '../config/config.types.js';

export const SQL_MODE_ALLOWED: Record<SqlMode, string[]> = {
  SAFE: ['SELECT'],
  WRITE: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
  FULL: [],
};

type BlockedSqlRule = {
  pattern: RegExp;
  reason: string;
};

const BLOCKED_SQL_RULES: BlockedSqlRule[] = [
  {
    pattern: /^DROP\s+(DATABASE|SCHEMA)\b/i,
    reason: 'Dropping a database/schema is blocked.',
  },
  {
    pattern: /^DROP\b/i,
    reason: 'DROP statements are blocked.',
  },
  {
    pattern: /^TRUNCATE\b/i,
    reason: 'TRUNCATE statements are blocked.',
  },
  {
    pattern: /^ALTER\s+(DATABASE|SCHEMA)\b/i,
    reason: 'ALTER DATABASE/SCHEMA statements are blocked.',
  },
  {
    pattern: /^RENAME\s+TABLE\b/i,
    reason: 'RENAME TABLE statements are blocked.',
  },
];

export function stripSqlComments(sql: string): string {
  return sql
    .replace(/--[^\n]*/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .trim();
}

export function getBlockedSqlReason(sql: string): string | undefined {
  const normalized = stripSqlComments(sql);
  for (const rule of BLOCKED_SQL_RULES) {
    if (rule.pattern.test(normalized)) {
      return rule.reason;
    }
  }

  return undefined;
}

export function isSqlAllowedInMode(sql: string, mode: SqlMode): boolean {
  const allowed = SQL_MODE_ALLOWED[mode];
  if (allowed.length === 0) {
    return true;
  }

  const withoutComments = stripSqlComments(sql);

  const firstToken = withoutComments.split(/\s+/)[0]?.toUpperCase();
  if (!firstToken) {
    return false;
  }

  return allowed.includes(firstToken);
}
