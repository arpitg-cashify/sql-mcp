import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { AppModule } from './app.module.js';
import { McpHttpGatewayService } from './mcp/mcp-http-gateway.service.js';
import { McpServerFactory } from './mcp/mcp-server.factory.js';

const USE_STDIO = process.argv.includes('--stdio') || process.env.MCP_TRANSPORT === 'stdio';

function setupShutdown(cleanup: () => Promise<void>): void {
  let shuttingDown = false;

  const handler = (signal: NodeJS.Signals) => {
    if (shuttingDown) {
      return;
    }

    shuttingDown = true;
    if (!USE_STDIO) {
      console.error('Received %s, shutting down...', signal);
    }

    void cleanup()
      .then(() => process.exit(0))
      .catch((error) => {
        const message = error instanceof Error ? error.message : String(error);
        console.error('Shutdown failed:', message);
        process.exit(1);
      });
  };

  process.on('SIGINT', handler);
  process.on('SIGTERM', handler);
}

async function bootstrapHttp() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const httpGateway = app.get(McpHttpGatewayService);
  await httpGateway.start();

  setupShutdown(async () => {
    await app.close();
  });
}

async function bootstrapStdio() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
  });
  const serverFactory = app.get(McpServerFactory);

  const user = process.env.MCP_SQL_USER?.trim();
  const password = process.env.MCP_SQL_PASSWORD;
  const options =
    user && password !== undefined ? { credentials: { user, password } } : {};

  const mcpServer = serverFactory.createServer(options);
  const transport = new StdioServerTransport();

  setupShutdown(async () => {
    await mcpServer.close().catch(() => undefined);
    await app.close();
  });

  await mcpServer.connect(transport);
}

async function bootstrap() {
  if (USE_STDIO) {
    await bootstrapStdio();
  } else {
    await bootstrapHttp();
  }
}

bootstrap().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error('Fatal:', message);
  process.exit(1);
});
