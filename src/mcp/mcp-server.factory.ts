import { Injectable } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { AppConfigService } from '../config/app-config.service.js';
import type { SqlCredentials } from '../sql/sql-executor.service.js';
import { SqlExecutorService } from '../sql/sql-executor.service.js';

export type McpServerInitOptions = {
  credentials?: SqlCredentials;
};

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

function findDatabaseIgnoreCase(databases: string[], name: string): string | undefined {
  return databases.find((candidate) => candidate.toLowerCase() === name.toLowerCase());
}

/** Creates a new MCP server instance per session (each session gets its own server). */
@Injectable()
export class McpServerFactory {
  constructor(
    private readonly configService: AppConfigService,
    private readonly sqlExecutor: SqlExecutorService,
  ) {}

  createServer(options: McpServerInitOptions = {}): McpServer {
    const config = this.configService.getConfig();
    const initialUser = options.credentials?.user?.trim();

    const sessionState: SessionSqlState = {
      credentials:
        initialUser && options.credentials
          ? {
              user: initialUser,
              password: options.credentials.password,
            }
          : undefined,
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

    const refreshDatabases = async (): Promise<{
      success: boolean;
      executionTimeMs: number;
      error?: string;
    }> => {
      if (!sessionState.credentials) {
        return {
          success: false,
          executionTimeMs: 0,
          error: 'No MySQL user is connected.',
        };
      }

      const result = await this.sqlExecutor.listDatabases(sessionState.credentials);
      if (!result.success) {
        return {
          success: false,
          executionTimeMs: result.executionTimeMs,
          error: result.error,
        };
      }

      sessionState.availableDatabases = result.databases ?? [];

      if (sessionState.selectedDatabase) {
        const matched = findDatabaseIgnoreCase(
          sessionState.availableDatabases,
          sessionState.selectedDatabase,
        );

        sessionState.selectedDatabase = matched;
      }

      return {
        success: true,
        executionTimeMs: result.executionTimeMs,
      };
    };

    server.registerTool(
      'list_databases',
      {
        description:
          'List accessible databases for the current MySQL user. If credentials are set in mcp.json headers, this works without connect_mysql_user.',
        inputSchema: {},
      },
      async () => {
        if (!sessionState.credentials) {
          return {
            content: [
              {
                type: 'text',
                text: [
                  'No MySQL user is connected.',
                  'Either configure headers in mcp.json (`x-sql-user`, `x-sql-password`) or call `connect_mysql_user`.',
                ].join('\n'),
              },
            ],
            isError: true,
          };
        }

        const result = await refreshDatabases();
        if (!result.success) {
          return {
            content: [
              {
                type: 'text',
                text: `Failed to list databases: ${result.error ?? 'Unknown error'} (${result.executionTimeMs}ms)`,
              },
            ],
            isError: true,
          };
        }

        const selected = sessionState.selectedDatabase
          ? `Selected database: ${sessionState.selectedDatabase}`
          : 'Selected database: (none)';

        return {
          content: [
            {
              type: 'text',
              text: [
                `Connected to MySQL at ${config.database.host}:${config.database.port} as "${sessionState.credentials.user}" (${result.executionTimeMs}ms).`,
                'Accessible databases:',
                formatDatabaseList(sessionState.availableDatabases),
                selected,
              ].join('\n'),
            },
          ],
        };
      },
    );

    server.registerTool(
      'connect_mysql_user',
      {
        description:
          'Connect to MySQL using username/password, then fetch all databases accessible to that user.',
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
        description:
          'Select one database from the currently accessible databases (from list_databases or connect_mysql_user).',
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
                text: [
                  'No MySQL user is connected.',
                  'Either configure headers in mcp.json (`x-sql-user`, `x-sql-password`) or call `connect_mysql_user`.',
                ].join('\n'),
              },
            ],
            isError: true,
          };
        }

        if (sessionState.availableDatabases.length === 0) {
          const refreshResult = await refreshDatabases();
          if (!refreshResult.success) {
            return {
              content: [
                {
                  type: 'text',
                  text: `Failed to list databases: ${refreshResult.error ?? 'Unknown error'} (${refreshResult.executionTimeMs}ms)`,
                },
              ],
              isError: true,
            };
          }
        }

        const requested = database.trim();
        const matchedDatabase = findDatabaseIgnoreCase(sessionState.availableDatabases, requested);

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
          'Execute SQL against the selected database. If credentials are not preconfigured in headers, call connect_mysql_user first.',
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
                text: [
                  'No MySQL user is connected.',
                  'Either configure headers in mcp.json (`x-sql-user`, `x-sql-password`) or call `connect_mysql_user`.',
                ].join('\n'),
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
                text: 'No database selected. Call `list_databases` and then `select_database`.',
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
