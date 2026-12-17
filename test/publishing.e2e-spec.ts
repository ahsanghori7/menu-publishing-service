import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { AuditEntryEntity, PublishRequestEntity, StorePublicationEntity } from '../src/persistence/entities';
import { countRows, createTestContext, TestContext } from './helpers';

const FRANCHISOR_A = 'Bearer fr-a-admin';
const READER_A = 'Bearer reader-a-001';
const OUTSIDER_A = 'Bearer outsider-a';
const FRANCHISOR_B = 'Bearer fr-b-admin';
const READER_B = 'Bearer reader-b-001';

let ctx: TestContext;
let app: INestApplication;

beforeEach(async () => {
  ctx = await createTestContext();
  app = ctx.app;
});

afterEach(async () => {
  await ctx.close();
});

function publish(
  token: string,
  storeId: string,
  key: string | null,
  body: Record<string, unknown>,
) {
  const req = request(app.getHttpServer())
    .post(`/stores/${storeId}/menu-publications`)
    .set('Authorization', token)
    .send(body);
  if (key !== null) {
    req.set('Idempotency-Key', key);
  }
  return req;
}

function readCurrent(token: string, storeId: string) {
  return request(app.getHttpServer()).get(`/stores/${storeId}/menu/current`).set('Authorization', token);
}

describe('publish and read', () => {
  it('publishes an approved version and returns it from the current-menu read', async () => {
    const published = await publish(FRANCHISOR_A, 'store-001', 'key-1', { menuVersionId: 'mv-a-1', revision: 1 });
    expect(published.status).toBe(201);
    expect(published.body).toMatchObject({ storeId: 'store-001', revision: 1, menuVersionId: 'mv-a-1', replayed: false });

    const current = await readCurrent(READER_A, 'store-001');
    expect(current.status).toBe(200);
    expect(current.body.publication).toMatchObject({ revision: 1, menuVersionId: 'mv-a-1' });
    expect(current.body.publication.snapshot).toEqual({
      name: 'Summer Menu',
      items: [
        { sku: 'A-BURGER', name: 'Classic Burger', priceCents: 900 },
        { sku: 'A-FRIES', name: 'Fries', priceCents: 350 },
      ],
    });
  });

  it('returns an explicit null publication when the store has never been published to', async () => {
    const current = await readCurrent(READER_B, 'store-001');
    expect(current.status).toBe(200);
    expect(current.body).toEqual({ storeId: 'store-001', publication: null });
  });

  it('accepts a later revision and replaces the current publication', async () => {
    await publish(FRANCHISOR_A, 'store-001', 'k1', { menuVersionId: 'mv-a-1', revision: 1 });
    const second = await publish(FRANCHISOR_A, 'store-001', 'k2', { menuVersionId: 'mv-a-3', revision: 3 });
    expect(second.status).toBe(201);

    const current = await readCurrent(FRANCHISOR_A, 'store-001');
    expect(current.body.publication.revision).toBe(3);
    expect(current.body.publication.snapshot.name).toBe('Winter Menu');
  });
});

describe('invalid or unapproved versions', () => {
  it('rejects an unapproved (draft) version and leaves the publication untouched', async () => {
    const res = await publish(FRANCHISOR_A, 'store-001', 'k-draft', { menuVersionId: 'mv-a-4', revision: 4 });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe('VERSION_NOT_APPROVED');

    const current = await readCurrent(FRANCHISOR_A, 'store-001');
    expect(current.body.publication).toBeNull();
  });

  it('returns 404 for a menu version that does not exist in the tenant', async () => {
    const res = await publish(FRANCHISOR_A, 'store-001', 'k-missing', { menuVersionId: 'mv-nope', revision: 1 });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('MENU_VERSION_NOT_FOUND');
  });

  it('rejects a request revision that differs from the version revision', async () => {
    const res = await publish(FRANCHISOR_A, 'store-001', 'k-mismatch', { menuVersionId: 'mv-a-3', revision: 2 });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe('REVISION_MISMATCH');
  });

  it('rejects a missing or invalid revision with 400', async () => {
    const missing = await publish(FRANCHISOR_A, 'store-001', 'k-norev', { menuVersionId: 'mv-a-1' });
    expect(missing.status).toBe(400);
    expect(missing.body.error).toBe('VALIDATION_FAILED');

    const zero = await publish(FRANCHISOR_A, 'store-001', 'k-zero', { menuVersionId: 'mv-a-1', revision: 0 });
    expect(zero.status).toBe(400);
  });

  it('rejects a missing Idempotency-Key with 400', async () => {
    const res = await publish(FRANCHISOR_A, 'store-001', null, { menuVersionId: 'mv-a-1', revision: 1 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('VALIDATION_FAILED');
  });

  it('returns 404 for a store that does not exist in the tenant', async () => {
    const res = await publish(FRANCHISOR_A, 'store-999', 'k-nostore', { menuVersionId: 'mv-a-1', revision: 1 });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('STORE_NOT_FOUND');
  });
});

describe('forbidden access', () => {
  it('returns 401 without a known principal', async () => {
    const res = await request(app.getHttpServer()).get('/stores/store-001/menu/current');
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('UNAUTHENTICATED');
  });

  it('forbids a store reader from publishing, even to its own store', async () => {
    const res = await publish(READER_A, 'store-001', 'k-reader', { menuVersionId: 'mv-a-1', revision: 1 });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('FORBIDDEN');
    expect(await countRows(ctx.dataDir, 'tenant-a', AuditEntryEntity)).toBe(0);
  });

  it('forbids an unauthorized tenant member from reading or publishing', async () => {
    const read = await readCurrent(OUTSIDER_A, 'store-001');
    expect(read.status).toBe(403);

    const write = await publish(OUTSIDER_A, 'store-001', 'k-out', { menuVersionId: 'mv-a-1', revision: 1 });
    expect(write.status).toBe(403);
  });

  it('forbids a store reader from reading a store outside its assignment', async () => {
    const res = await readCurrent(READER_A, 'store-002');
    expect(res.status).toBe(403);
  });

  it('allows a franchisor to read any store in its tenant', async () => {
    const res = await readCurrent(FRANCHISOR_A, 'store-002');
    expect(res.status).toBe(200);
    expect(res.body.publication).toBeNull();
  });
});

describe('tenant isolation', () => {
  it('never returns another tenant data, even for the same store id', async () => {
    const aPublish = await publish(FRANCHISOR_A, 'store-001', 'iso-a', { menuVersionId: 'mv-a-2', revision: 2 });
    expect(aPublish.status).toBe(201);

    const bRead = await readCurrent(READER_B, 'store-001');
    expect(bRead.body).toEqual({ storeId: 'store-001', publication: null });

    const bPublish = await publish(FRANCHISOR_B, 'store-001', 'iso-b', { menuVersionId: 'mv-b-1', revision: 1 });
    expect(bPublish.status).toBe(201);

    const aRead = await readCurrent(READER_A, 'store-001');
    expect(aRead.body.publication.snapshot.name).toBe('Autumn Menu');
    const bReadAfter = await readCurrent(READER_B, 'store-001');
    expect(bReadAfter.body.publication.snapshot.name).toBe('Coastal Summer');
  });

  it('cannot publish a version from another tenant', async () => {
    const res = await publish(FRANCHISOR_B, 'store-001', 'iso-cross', { menuVersionId: 'mv-a-1', revision: 1 });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('MENU_VERSION_NOT_FOUND');
  });
});

describe('stale revisions', () => {
  it('rejects equal and older revisions with 409 and keeps the current publication', async () => {
    await publish(FRANCHISOR_A, 'store-001', 's-1', { menuVersionId: 'mv-a-2', revision: 2 });

    const equal = await publish(FRANCHISOR_A, 'store-001', 's-2', { menuVersionId: 'mv-a-2', revision: 2 });
    expect(equal.status).toBe(409);
    expect(equal.body.error).toBe('STALE_REVISION');

    const older = await publish(FRANCHISOR_A, 'store-001', 's-3', { menuVersionId: 'mv-a-1', revision: 1 });
    expect(older.status).toBe(409);
    expect(older.body.error).toBe('STALE_REVISION');

    const current = await readCurrent(FRANCHISOR_A, 'store-001');
    expect(current.body.publication.revision).toBe(2);
  });
});

describe('idempotency', () => {
  it('returns the original result for a retry with the same key and version, without a new audit entry', async () => {
    const first = await publish(FRANCHISOR_A, 'store-001', 'retry-1', { menuVersionId: 'mv-a-1', revision: 1 });
    expect(first.status).toBe(201);

    const retry = await publish(FRANCHISOR_A, 'store-001', 'retry-1', { menuVersionId: 'mv-a-1', revision: 1 });
    expect(retry.status).toBe(200);
    expect(retry.body).toEqual({ ...first.body, replayed: true });

    expect(await countRows(ctx.dataDir, 'tenant-a', AuditEntryEntity)).toBe(1);
    expect(await countRows(ctx.dataDir, 'tenant-a', PublishRequestEntity)).toBe(1);
    expect(await countRows(ctx.dataDir, 'tenant-a', StorePublicationEntity)).toBe(1);
  });

  it('rejects reuse of a key with a different version with 409 and changes nothing', async () => {
    await publish(FRANCHISOR_A, 'store-001', 'conflict-1', { menuVersionId: 'mv-a-1', revision: 1 });

    const conflict = await publish(FRANCHISOR_A, 'store-001', 'conflict-1', { menuVersionId: 'mv-a-3', revision: 3 });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error).toBe('IDEMPOTENCY_KEY_CONFLICT');

    const current = await readCurrent(FRANCHISOR_A, 'store-001');
    expect(current.body.publication.revision).toBe(1);
    expect(await countRows(ctx.dataDir, 'tenant-a', AuditEntryEntity)).toBe(1);
  });

  it('scopes idempotency keys per store: the same key may be used for a different store', async () => {
    const a = await publish(FRANCHISOR_A, 'store-001', 'shared-key', { menuVersionId: 'mv-a-1', revision: 1 });
    const b = await publish(FRANCHISOR_A, 'store-002', 'shared-key', { menuVersionId: 'mv-a-1', revision: 1 });
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
  });
});

describe('concurrency and rollback', () => {
  it('lets only one of several concurrent duplicate requests publish', async () => {
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => publish(FRANCHISOR_A, 'store-001', 'dup-key', { menuVersionId: 'mv-a-2', revision: 2 })),
    );
    const statuses = responses.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.every((s) => s === 200 || s === 201)).toBe(true);
    expect(await countRows(ctx.dataDir, 'tenant-a', AuditEntryEntity)).toBe(1);
  });

  it('never lets the revision regress under concurrent publishes of different revisions', async () => {
    const attempts = [
      { key: 'c-a', menuVersionId: 'mv-a-1', revision: 1 },
      { key: 'c-b', menuVersionId: 'mv-a-3', revision: 3 },
      { key: 'c-c', menuVersionId: 'mv-a-2', revision: 2 },
      { key: 'c-d', menuVersionId: 'mv-a-3', revision: 3 },
      { key: 'c-e', menuVersionId: 'mv-a-1', revision: 1 },
    ];
    const responses = await Promise.all(
      attempts.map((a) => publish(FRANCHISOR_A, 'store-001', a.key, { menuVersionId: a.menuVersionId, revision: a.revision })),
    );

    const successes = responses.filter((r) => r.status === 201).map((r) => r.body.revision);
    const others = responses.filter((r) => r.status !== 201);
    expect(successes.length).toBeGreaterThanOrEqual(1);
    expect(others.every((r) => r.status === 409 && r.body.error === 'STALE_REVISION')).toBe(true);

    expect(await countRows(ctx.dataDir, 'tenant-a', AuditEntryEntity)).toBe(successes.length);
    const current = await readCurrent(FRANCHISOR_A, 'store-001');
    expect(current.body.publication.revision).toBe(Math.max(...successes));
  });

  it('rolls back the publication, request record and audit entry when a failure occurs after the publication write', async () => {
    const first = await publish(FRANCHISOR_A, 'store-001', 'rb-1', { menuVersionId: 'mv-a-1', revision: 1 });
    expect(first.status).toBe(201);

    ctx.hooks.failNextPublicationWrite = true;
    const failed = await publish(FRANCHISOR_A, 'store-001', 'rb-2', { menuVersionId: 'mv-a-2', revision: 2 });
    expect(failed.status).toBe(500);
    expect(failed.body).toEqual({ error: 'INTERNAL_ERROR', message: 'An unexpected error occurred' });
    expect(JSON.stringify(failed.body)).not.toContain('simulated');

    const current = await readCurrent(FRANCHISOR_A, 'store-001');
    expect(current.body.publication.revision).toBe(1);
    expect(await countRows(ctx.dataDir, 'tenant-a', AuditEntryEntity)).toBe(1);
    expect(await countRows(ctx.dataDir, 'tenant-a', PublishRequestEntity)).toBe(1);

    const retried = await publish(FRANCHISOR_A, 'store-001', 'rb-2', { menuVersionId: 'mv-a-2', revision: 2 });
    expect(retried.status).toBe(201);
    expect(retried.body.replayed).toBe(false);
  });
});

describe('error envelope', () => {
  it('returns VALIDATION_FAILED for a malformed JSON body', async () => {
    const res = await request(app.getHttpServer())
      .post('/stores/store-001/menu-publications')
      .set('Authorization', FRANCHISOR_A)
      .set('Idempotency-Key', 'bad-json')
      .set('Content-Type', 'application/json')
      .send('{"menuVersionId": ');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('VALIDATION_FAILED');
    expect(typeof res.body.message).toBe('string');
  });

  it('returns NOT_FOUND in the documented shape for an unknown route', async () => {
    const res = await request(app.getHttpServer()).get('/no/such/route').set('Authorization', FRANCHISOR_A);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'NOT_FOUND', message: 'Route not found' });
  });

  it('keeps documented codes for service errors (no framework wrapping)', async () => {
    const res = await request(app.getHttpServer()).get('/stores/store-001/menu/current');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'UNAUTHENTICATED', message: 'Missing or unknown principal' });
  });
});
