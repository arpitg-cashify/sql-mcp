import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/config.module.js';
import { McpModule } from './mcp/mcp.module.js';
import { SqlModule } from './sql/sql.module.js';

@Module({
  imports: [AppConfigModule, SqlModule, McpModule],
})
export class AppModule {}
