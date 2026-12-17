import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { HttpException } from '@nestjs/common';
import { AuditEntryEntity, PublishRequestEntity, StorePublicationEntity } from '../src/persistence/entities';
import { TenantDatabases } from '../src/persistence/tenant-databases';
import { PublicationService, PublishResult } from '../src/publishing/publication.service';
import { TEST_PRINCIPALS } from '../src/auth/test-principals';
import { seedTenant } from '../src/seed/seed-data';
import { countRows, openTenantDb } from './helpers';

const principal = TEST_PRINCIPALS['fr-a-admin'];

describe('two app instances sharing one tenant database', () => {
  let dataDir: string;
  let instances: { service: PublicationService; tenants: TenantDatabases }[];

  beforeEach(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'menu-multi-'));
    const ds = await openTenantDb(dataDir, 'tenant-a', true);
    try {
      await seedTenant(ds, 'tenant-a');
    } finally {
      await ds.destroy();
    }
    instances = [0, 1].map(() => {
      const tenants = new TenantDatabases(dataDir);
      return { tenants, service: new PublicationService(tenants, {}) };
    });
  });

  afterEach(async () => {
    for (const instance of instances) {
      await instance.tenants.onModuleDestroy();
    }
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  it('never regresses the revision and never double-publishes when requests interleave across instances', async () => {
    const attempts = [
      { key: 'm-1', menuVersionId: 'mv-a-1', revision: 1 },
      { key: 'm-2', menuVersionId: 'mv-a-3', revision: 3 },
      { key: 'm-3', menuVersionId: 'mv-a-2', revision: 2 },
      { key: 'm-4', menuVersionId: 'mv-a-3', revision: 3 },
      { key: 'm-5', menuVersionId: 'mv-a-1', revision: 1 },
      { key: 'm-6', menuVersionId: 'mv-a-2', revision: 2 },
      { key: 'm-7', menuVersionId: 'mv-a-3', revision: 3 },
      { key: 'm-8', menuVersionId: 'mv-a-2', revision: 2 },
    ];

    const outcomes = await Promise.allSettled(
      attempts.map((a, i) =>
        instances[i % 2].service.publish(principal, 'store-001', a.key, {
          menuVersionId: a.menuVersionId,
          revision: a.revision,
        }),
      ),
    );

    const successes = outcomes
      .filter((o): o is PromiseFulfilledResult<PublishResult> => o.status === 'fulfilled')
      .map((o) => o.value.revision);
    const failures = outcomes
      .filter((o): o is PromiseRejectedResult => o.status === 'rejected')
      .map((o) => (o.reason instanceof HttpException ? `${o.reason.getStatus()} ${JSON.stringify(o.reason.getResponse())}` : String(o.reason)));

    expect(failures.filter((f) => !f.startsWith('409 {"error":"STALE_REVISION"'))).toEqual([]);
    expect(successes.length).toBeGreaterThanOrEqual(1);

    const ds = await openTenantDb(dataDir, 'tenant-a');
    try {
      const pub = await ds.getRepository(StorePublicationEntity).findOneByOrFail({ storeId: 'store-001' });
      expect(pub.revision).toBe(Math.max(...successes));
      expect(await ds.getRepository(AuditEntryEntity).count()).toBe(successes.length);
      expect(await ds.getRepository(PublishRequestEntity).count()).toBe(successes.length);
    } finally {
      await ds.destroy();
    }
    expect(await countRows(dataDir, 'tenant-a', AuditEntryEntity)).toBe(successes.length);
  });
});
