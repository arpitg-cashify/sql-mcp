function parseIntOrDefault(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizePath(value: string | undefined): string {
  const path = value ?? '/mcp';
  return path.startsWith('/') ? path : `/${path}`;
}

export default () => ({
  mcp: {
    host: process.env.MCP_HOST ?? '0.0.0.0',
    port: parseIntOrDefault(process.env.MCP_PORT, 8787),
    path: normalizePath(process.env.MCP_PATH),
    serverName: process.env.MCP_SERVER_NAME ?? 'sql-mcp',
    serverVersion: process.env.MCP_SERVER_VERSION ?? '2.0.0',
  },
  sqlMode: (process.env.SQL_MODE ?? 'SAFE').toUpperCase(),
  database: {
    host: process.env.DATABASE_HOST ?? '127.0.0.1',
    port: parseIntOrDefault(process.env.DATABASE_PORT, 3306),
  },
});
