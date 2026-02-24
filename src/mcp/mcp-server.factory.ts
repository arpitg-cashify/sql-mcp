import { Injectable } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { AppConfigService } from '../config/app-config.service.js';
import type { SqlCredentials } from '../sql/sql-executor.service.js';
import { SqlExecutorService } from '../sql/sql-executor.service.js';

type SessionSqlState = {
  credentials?: SqlCredentials;
  availableDatabases: string[];
  selectedDatabase?: string;
};

function formatDatabaseList(databases: string[]): string {
  if (databases.length === 0) {
    return '- (none)';
  }

  return databases.map((name) => `- ${name}`).join('\n');
}

/** Creates a new MCP server instance per session (each session gets its own server). */
@Injectable()
export class McpServerFactory {
  constructor(
    private readonly configService: AppConfigService,
    private readonly sqlExecutor: SqlExecutorService,
  ) {}

  createServer(): McpServer {
    const config = this.configService.getConfig();
    const sessionState: SessionSqlState = {
      availableDatabases: [],
    };

    const server = new McpServer(
      {
        name: config.serverName,
        version: config.serverVersion,
      },
      {
        capabilities: {
          logging: {},
        },
      },
    );

    server.registerTool(
      'connect_mysql_user',
      {
        description:
          'Connect to MySQL using username/password, then fetch all databases accessible to that user. Call this first.',
        inputSchema: {
          user: z.string().min(1).describe('MySQL username'),
          password: z.string().describe('MySQL password (use empty string if no password)'),
        },
      },
      async ({ user, password }) => {
        const username = user.trim();
        const result = await this.sqlExecutor.listDatabases({
          user: username,
          password,
        });

        if (!result.success) {
          return {
            content: [
              {
                type: 'text',
                text: `Connection failed: ${result.error ?? 'Unknown error'} (${result.executionTimeMs}ms)`,
              },
            ],
            isError: true,
          };
        }

        sessionState.credentials = {
          user: username,
          password,
        };
        sessionState.availableDatabases = result.databases ?? [];
        sessionState.selectedDatabase = undefined;

        return {
          content: [
            {
              type: 'text',
              text: [
                `Connected to MySQL at ${config.database.host}:${config.database.port} as "${username}" (${result.executionTimeMs}ms).`,
                'Accessible databases:',
                formatDatabaseList(sessionState.availableDatabases),
                'Now call `select_database` with the database you want to use.',
              ].join('\n'),
            },
          ],
        };
      },
    );

    server.registerTool(
      'select_database',
      {
        description: 'Select one database from the accessible databases fetched by connect_mysql_user.',
        inputSchema: {
          database: z.string().min(1).describe('Database name to use for SQL operations'),
        },
      },
      async ({ database }) => {
        if (!sessionState.credentials) {
          return {
            content: [
              {
                type: 'text',
                text: 'No MySQL user is connected. Call `connect_mysql_user` first.',
              },
            ],
            isError: true,
          };
        }

        const requested = database.trim();
        const matchedDatabase = sessionState.availableDatabases.find(
          (name) => name.toLowerCase() === requested.toLowerCase(),
        );

        if (!matchedDatabase) {
          return {
            content: [
              {
                type: 'text',
                text: [
                  `Database "${requested}" is not in the accessible list.`,
                  'Accessible databases:',
                  formatDatabaseList(sessionState.availableDatabases),
                ].join('\n'),
              },
            ],
            isError: true,
          };
        }

        sessionState.selectedDatabase = matchedDatabase;

        return {
          content: [
            {
              type: 'text',
              text: `Database selected: ${matchedDatabase}. You can now call \`execute_sql\`.`,
            },
          ],
        };
      },
    );

    server.registerTool(
      'execute_sql',
      {
        description:
          'Execute SQL against the selected database. Call connect_mysql_user and select_database first.',
        inputSchema: {
          sql: z.string().min(1).describe('The SQL statement to execute'),
        },
      },
      async ({ sql }) => {
        if (!sessionState.credentials) {
          return {
            content: [
              {
                type: 'text',
                text: 'No MySQL user is connected. Call `connect_mysql_user` first.',
              },
            ],
            isError: true,
          };
        }

        if (!sessionState.selectedDatabase) {
          return {
            content: [
              {
                type: 'text',
                text: 'No database selected. Call `select_database` first.',
              },
            ],
            isError: true,
          };
        }

        const result = await this.sqlExecutor.execute(sql, {
          user: sessionState.credentials.user,
          password: sessionState.credentials.password,
          database: sessionState.selectedDatabase,
        });

        if (!result.success) {
          return {
            content: [
              {
                type: 'text',
                text: `Error: ${result.error ?? 'Unknown SQL error'} (${result.executionTimeMs}ms)`,
              },
            ],
            isError: true,
          };
        }

        const payload =
          result.rows !== undefined
            ? {
                database: sessionState.selectedDatabase,
                rows: result.rows,
                executionTimeMs: result.executionTimeMs,
              }
            : {
                database: sessionState.selectedDatabase,
                affectedRows: result.affectedRows,
                executionTimeMs: result.executionTimeMs,
              };

        return {
          content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
        };
      },
    );

    return server;
  }
}
