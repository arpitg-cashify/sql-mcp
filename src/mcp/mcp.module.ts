import { Module } from '@nestjs/common';
import { SqlModule } from '../sql/sql.module.js';
import { McpHttpGatewayService } from './mcp-http-gateway.service.js';
import { McpServerFactory } from './mcp-server.factory.js';

@Module({
  imports: [SqlModule],
  providers: [McpServerFactory, McpHttpGatewayService],
  exports: [McpHttpGatewayService],
})
export class McpModule {}
