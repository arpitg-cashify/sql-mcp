export type SqlMode = 'SAFE' | 'WRITE' | 'FULL';

export type DatabaseConfig = {
  host: string;
  port: number;
};

export type AppConfig = {
  host: string;
  port: number;
  path: string;
  serverName: string;
  serverVersion: string;
  sqlMode: SqlMode;
  database: DatabaseConfig;
};
