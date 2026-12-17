import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DataSource, EntityTarget, ObjectLiteral } from 'typeorm';
import { AppModule } from '../src/app.module';
import { ENTITIES } from '../src/persistence/entities';
import { PUBLISH_HOOKS, PublishHooks } from '../src/publishing/publish-hooks';
import { seedTenant } from '../src/seed/seed-data';
import { KNOWN_TENANTS } from '../src/domain/constants';

export interface TestContext {
  app: INestApplication;
  dataDir: string;
  hooks: { failNextPublicationWrite: boolean } & PublishHooks;
  close(): Promise<void>;
}

export async function openTenantDb(
  dataDir: string,
  tenantId: string,
  synchronize = false,
): Promise<DataSource> {
  const dataSource = new DataSource({
    type: 'better-sqlite3',
    database: path.join(dataDir, `${tenantId}.sqlite`),
    entities: ENTITIES,
    synchronize,
  });
  return dataSource.initialize();
}

export async function countRows<T extends ObjectLiteral>(
  dataDir: string,
  tenantId: string,
  entity: EntityTarget<T>,
): Promise<number> {
  const dataSource = await openTenantDb(dataDir, tenantId);
  try {
    return await dataSource.getRepository(entity).count();
  } finally {
    await dataSource.destroy();
  }
}

export async function createTestContext(): Promise<TestContext> {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'menu-publishing-test-'));
  process.env.TENANT_DATA_DIR = dataDir;

  for (const tenantId of KNOWN_TENANTS) {
    const dataSource = await openTenantDb(dataDir, tenantId, true);
    try {
      await seedTenant(dataSource, tenantId);
    } finally {
      await dataSource.destroy();
    }
  }

  const hooks = {
    failNextPublicationWrite: false,
    afterPublicationWrite: async () => {
      if (hooks.failNextPublicationWrite) {
        hooks.failNextPublicationWrite = false;
        throw new Error('simulated failure after publication write');
      }
    },
  };

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PUBLISH_HOOKS)
    .useValue(hooks)
    .compile();
  const app = moduleRef.createNestApplication();
  await app.init();

  return {
    app,
    dataDir,
    hooks,
    close: async () => {
      await app.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
    },
  };
}
