import * as path from 'path';
import { KNOWN_TENANTS } from '../domain/constants';
import { ENTITIES } from '../persistence/entities';
import { DataSource } from 'typeorm';
import { seedTenant } from './seed-data';

async function main(): Promise<void> {
  const dataDir = process.env.TENANT_DATA_DIR ?? path.join(process.cwd(), 'data');
  for (const tenantId of KNOWN_TENANTS) {
    const dataSource = new DataSource({
      type: 'better-sqlite3',
      database: path.join(dataDir, `${tenantId}.sqlite`),
      entities: ENTITIES,
      synchronize: true,
    });
    await dataSource.initialize();
    try {
      await seedTenant(dataSource, tenantId);
      console.log(`Seeded ${tenantId} -> ${dataSource.options.database}`);
    } finally {
      await dataSource.destroy();
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
