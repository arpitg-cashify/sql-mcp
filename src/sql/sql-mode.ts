import type { SqlMode } from '../config/config.types.js';

export type SqlCategory = 'DQL' | 'DML' | 'DDL' | 'TCL' | 'DCL';

const SQL_CATEGORIES: SqlCategory[] = ['DQL', 'DML', 'DDL', 'TCL', 'DCL'];

const SQL_KEYWORD_CATEGORY: Record<string, SqlCategory> = {
  SELECT: 'DQL',
  SHOW: 'DQL',
  DESCRIBE: 'DQL',
  DESC: 'DQL',
  EXPLAIN: 'DQL',

  INSERT: 'DML',
  UPDATE: 'DML',
  DELETE: 'DML',
  REPLACE: 'DML',

  CREATE: 'DDL',
  ALTER: 'DDL',
  DROP: 'DDL',
  TRUNCATE: 'DDL',
  RENAME: 'DDL',

  START: 'TCL',
  BEGIN: 'TCL',
  COMMIT: 'TCL',
  ROLLBACK: 'TCL',
  SAVEPOINT: 'TCL',
  RELEASE: 'TCL',

  GRANT: 'DCL',
  REVOKE: 'DCL',
};

export const SQL_MODE_ALLOWED: Record<SqlMode, SqlCategory[]> = {
  SAFE: ['DQL'],
  WRITE: ['DQL', 'DML'],
  FULL: [...SQL_CATEGORIES],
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

export function getSqlCategory(sql: string): SqlCategory | undefined {
  const withoutComments = stripSqlComments(sql);
  const firstToken = withoutComments.split(/\s+/)[0]?.toUpperCase();
  if (!firstToken) {
    return undefined;
  }

  return SQL_KEYWORD_CATEGORY[firstToken];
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
  const category = getSqlCategory(sql);
  if (!category) {
    // FULL mode allows all statements, including unclassified ones.
    return mode === 'FULL';
  }

  if (allowed.length === 0) {
    return false;
  }

  return allowed.includes(category);
}
