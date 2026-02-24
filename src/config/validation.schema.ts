import Joi from 'joi';

export const envValidationSchema = Joi.object({
  MCP_HOST: Joi.string().default('0.0.0.0'),
  MCP_PORT: Joi.number().port().default(8787),
  MCP_PATH: Joi.string().default('/mcp'),
  MCP_SERVER_NAME: Joi.string().default('sql-mcp'),
  MCP_SERVER_VERSION: Joi.string().default('2.0.0'),
  DATABASE_HOST: Joi.string().default('127.0.0.1'),
  DATABASE_PORT: Joi.number().port().default(3306),
  SQL_MODE: Joi.string().valid('SAFE', 'WRITE', 'FULL').default('SAFE'),
});
