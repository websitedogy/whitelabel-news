import { Global, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool } from 'pg';
import { DatabaseService, POSTGRES_POOL } from './database.service.js';

const logger = new Logger('PostgresPool');

@Global()
@Module({
  providers: [
    {
      provide: POSTGRES_POOL,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const connectionString = configService.get<string>('DATABASE_URL');
        if (!connectionString) {
          throw new Error('DATABASE_URL must be configured.');
        }

        const pool = new Pool({
          connectionString,
          max: Number(configService.get<string>('PG_DIRECT_POOL_MAX') ?? 5),
          idleTimeoutMillis: Number(
            configService.get<string>('PG_POOL_IDLE_TIMEOUT_MS') ?? 30_000,
          ),
          connectionTimeoutMillis: Number(
            configService.get<string>('PG_POOL_CONNECT_TIMEOUT_MS') ?? 5_000,
          ),
        });

        pool.on('error', (error) => {
          logger.error('PostgreSQL pool error.', error.name);
        });
        return pool;
      },
    },
    DatabaseService,
  ],
  exports: [DatabaseService],
})
export class DatabaseModule {}
