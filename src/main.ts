import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { McpHttpGatewayService } from './mcp/mcp-http-gateway.service.js';

function setupShutdown(cleanup: () => Promise<void>): void {
  let shuttingDown = false;

  const handler = (signal: NodeJS.Signals) => {
    if (shuttingDown) {
      return;
    }

    shuttingDown = true;
    console.error('Received %s, shutting down...', signal);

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

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const httpGateway = app.get(McpHttpGatewayService);
  await httpGateway.start();

  setupShutdown(async () => {
    await app.close();
  });
}

bootstrap().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error('Fatal:', message);
  process.exit(1);
});
