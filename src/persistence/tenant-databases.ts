import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { DataSource } from 'typeorm';
import { KNOWN_TENANTS } from '../domain/constants';
import { ENTITIES } from './entities';

export const TENANT_DATA_DIR = 'TENANT_DATA_DIR';

/** One SQLite DataSource per tenant (`synchronize: true` for local use only). */
@Injectable()
export class TenantDatabases implements OnModuleDestroy {
  private readonly pools = new Map<string, Promise<DataSource>>();

  constructor(@Inject(TENANT_DATA_DIR) private readonly dataDir: string) {}

  forTenant(tenantId: string): Promise<DataSource> {
    if (!(KNOWN_TENANTS as readonly string[]).includes(tenantId)) {
      return Promise.reject(new Error(`Unknown tenant: ${tenantId}`));
    }
    let pool = this.pools.get(tenantId);
    if (!pool) {
      pool = this.open(tenantId);
      this.pools.set(tenantId, pool);
    }
    return pool;
  }

  private async open(tenantId: string): Promise<DataSource> {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const dataSource = new DataSource({
      type: 'better-sqlite3',
      database: path.join(this.dataDir, `${tenantId}.sqlite`),
      entities: ENTITIES,
      synchronize: true,
    });
    return dataSource.initialize();
  }

  async onModuleDestroy(): Promise<void> {
    for (const pool of this.pools.values()) {
      const dataSource = await pool;
      if (dataSource.isInitialized) {
        await dataSource.destroy();
      }
    }
    this.pools.clear();
  }
}
