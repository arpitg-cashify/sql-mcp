import { Module } from '@nestjs/common';
import { SqlExecutorService } from './sql-executor.service.js';

@Module({
  providers: [SqlExecutorService],
  exports: [SqlExecutorService],
})
export class SqlModule {}
