# SQL MCP Gateway (NestJS)

NestJS-based MCP gateway with chat-driven SQL tools.

## How it works

1. **Config** — Env vars → `configuration.ts` → `AppConfigService.getConfig()` (see `config.types.ts` for `AppConfig`).
2. **SQL** — `SqlExecutorService` validates SQL rules, lists accessible databases for a runtime MySQL user, and executes queries against the selected database.
3. **MCP** — Each HTTP session gets a new MCP server from `McpServerFactory` with tools:
   - `connect_mysql_user` (takes DB username/password and fetches accessible DBs)
   - `select_database` (choose one DB from accessible list)
   - `execute_sql` (runs SQL in selected DB)
4. **HTTP** — `McpHttpGatewayService` runs a raw Node HTTP server on `host:port`, forwards requests to `StreamableHTTPServerTransport` by session ID, and creates sessions on first Initialize POST.

## Structure

```text
src/
  main.ts
  app.module.ts
  config/
  sql/
  mcp/
```

`config/` uses standard Nest patterns:
- `@nestjs/config` `ConfigModule.forRoot(...)`
- centralized `configuration.ts`
- Joi environment validation schema

## Setup

```bash
npm install
cp .env.example .env
```

## Start (HTTP only)

```bash
npm start
```

MCP endpoint: `http://localhost:8787/mcp`

## Chat workflow

1. Call `connect_mysql_user` with MySQL `user` and `password`.
2. Agent gets accessible databases from server response.
3. Call `select_database` with one of those database names.
4. Call `execute_sql`.

## Use from any repo

`~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "sql-mcp": {
      "url": "http://localhost:8787/mcp"
    }
  }
}
```

## Behavior kept

- `execute_sql` MCP tool (now requires session user + selected database)
- SQL_MODE enforcement (`SAFE` / `WRITE` / `FULL`)
- Destructive SQL guard (`DROP`, `TRUNCATE`, `ALTER DATABASE/SCHEMA`, `RENAME TABLE` blocked)
- Streamable HTTP sessions at `/mcp`
