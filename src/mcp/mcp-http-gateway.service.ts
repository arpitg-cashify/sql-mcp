import http, { type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { AppConfigService } from '../config/app-config.service.js';
import { McpServerFactory, type McpServerInitOptions } from './mcp-server.factory.js';

type SessionContext = {
  server: McpServer;
  transport: StreamableHTTPServerTransport;
};

@Injectable()
export class McpHttpGatewayService implements OnApplicationShutdown {
  private readonly sessions = new Map<string, SessionContext>();
  private httpServer?: Server;

  constructor(
    private readonly configService: AppConfigService,
    private readonly serverFactory: McpServerFactory,
  ) {}

  async start(): Promise<void> {
    if (this.httpServer) {
      return;
    }

    const config = this.configService.getConfig();

    const httpServer = http.createServer((req, res) => {
      void this.handleRequest(req, res).catch((error) => {
        const message = error instanceof Error ? error.message : String(error);
        console.error('HTTP MCP request error:', message);
        if (!res.headersSent) {
          this.writeJsonRpcError(res, 500, -32603, 'Internal server error');
        }
      });
    });

    await new Promise<void>((resolve, reject) => {
      httpServer.once('error', reject);
      httpServer.listen(config.port, config.host, () => {
        httpServer.off('error', reject);
        resolve();
      });
    });

    this.httpServer = httpServer;
    console.error('SQL MCP gateway listening on http://%s:%d%s', config.host, config.port, config.path);
  }

  async stop(): Promise<void> {
    if (!this.httpServer) {
      return;
    }

    await Promise.all(
      [...this.sessions.entries()].map(([sessionId, context]) =>
        this.closeSession(sessionId, context),
      ),
    );

    const httpServer = this.httpServer;
    this.httpServer = undefined;

    await new Promise<void>((resolve, reject) => {
      httpServer.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.stop();
  }

  private async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const config = this.configService.getConfig();
    const method = req.method ?? 'GET';
    const host = req.headers.host ?? 'localhost';
    const url = new URL(req.url ?? '/', `http://${host}`);

    if (url.pathname !== config.path) {
      res.writeHead(404).end('Not Found');
      return;
    }

    if (!['GET', 'POST', 'DELETE'].includes(method)) {
      res.writeHead(405, { Allow: 'GET, POST, DELETE' }).end('Method Not Allowed');
      return;
    }

    let body: unknown;
    if (method === 'POST' || method === 'DELETE') {
      try {
        body = await this.readJsonBody(req);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.writeJsonRpcError(res, 400, -32700, `Invalid JSON payload: ${message}`);
        return;
      }
    }

    const sessionId = this.headerValue(req.headers['mcp-session-id']);
    if (sessionId) {
      const existingSession = this.sessions.get(sessionId);
      if (!existingSession) {
        this.writeJsonRpcError(res, 404, -32001, `Session not found: ${sessionId}`);
        return;
      }

      await existingSession.transport.handleRequest(req, res, body);
      if (method === 'DELETE') {
        await this.closeSession(sessionId, existingSession);
      }
      return;
    }

    if (method !== 'POST' || !isInitializeRequest(body)) {
      this.writeJsonRpcError(res, 400, -32000, 'Bad Request: No valid session ID provided');
      return;
    }

    const server = this.serverFactory.createServer(this.readServerInitOptions(req));
    let transport: StreamableHTTPServerTransport;
    transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      enableJsonResponse: true,
      onsessioninitialized: (initializedSessionId) => {
        this.sessions.set(initializedSessionId, { server, transport });
      },
    });

    transport.onclose = () => {
      const activeSessionId = transport.sessionId;
      if (activeSessionId) {
        this.sessions.delete(activeSessionId);
      }

      void server.close().catch(() => undefined);
    };

    await server.connect(transport);
    await transport.handleRequest(req, res, body);
  }

  private async closeSession(sessionId: string, context: SessionContext): Promise<void> {
    this.sessions.delete(sessionId);
    await context.transport.close().catch(() => undefined);
    await context.server.close().catch(() => undefined);
  }

  private headerValue(value: string | string[] | undefined): string | undefined {
    if (value === undefined) {
      return undefined;
    }

    return Array.isArray(value) ? value[0] : value;
  }

  private readServerInitOptions(req: IncomingMessage): McpServerInitOptions {
    const userHeader = this.headerValue(req.headers['x-sql-user']);
    const passwordHeader = this.headerValue(req.headers['x-sql-password']);
    const options: McpServerInitOptions = {};

    const username = userHeader?.trim();
    if (username && passwordHeader !== undefined) {
      options.credentials = {
        user: username,
        password: passwordHeader,
      };
    }

    return options;
  }

  private writeJsonRpcError(
    res: ServerResponse,
    statusCode: number,
    code: number,
    message: string,
  ): void {
    res.writeHead(statusCode, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        jsonrpc: '2.0',
        error: { code, message },
        id: null,
      }),
    );
  }

  private async readJsonBody(req: IncomingMessage): Promise<unknown> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }

    const raw = Buffer.concat(chunks).toString('utf8').trim();
    if (!raw) {
      return undefined;
    }

    return JSON.parse(raw) as unknown;
  }
}
