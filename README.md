# Menu Publishing Service

NestJS + TypeORM service that publishes an approved menu version to one store and reads that store's current published menu. Each tenant has its own SQLite database. All data is synthetic.

- Specification: [docs/SPEC.md](docs/SPEC.md)
- Production design note: [docs/DESIGN_NOTE.md](docs/DESIGN_NOTE.md)
- AI usage note: [docs/AI_USAGE.md](docs/AI_USAGE.md)

## Setup

Requires Node 22 and npm.

```powershell
npm install
npm run seed      # creates ./data/tenant-a.sqlite and ./data/tenant-b.sqlite with synthetic data
```

## Run

```powershell
npm run build
npm run start
```

Port defaults to 3000 (`PORT`). Tenant databases live in `TENANT_DATA_DIR` (default `./data`).

## Test

```powershell
npm test          # unit + end-to-end, against temporary SQLite copies, 33 tests
```

Each e2e suite creates a fresh temporary data directory, seeds both tenants, and boots the real app. Persistence assertions read the SQLite files directly.

## Authentication fixture

**Test stub only, not a production identity provider.** Send `Authorization: Bearer <principal id>`. The principal (and therefore the tenant) comes only from [src/auth/test-principals.ts](src/auth/test-principals.ts). No request body or header can change tenant or permissions.

| Principal | Tenant | Permissions | Store scope |
|---|---|---|---|
| `fr-a-admin` | tenant-a | menu:read, menu:publish | all stores in tenant |
| `reader-a-001` | tenant-a | menu:read | store-001 |
| `outsider-a` | tenant-a | none | none |
| `fr-b-admin` | tenant-b | menu:read, menu:publish | all stores in tenant |
| `reader-b-001` | tenant-b | menu:read | store-001 |

## Seed data

Both tenants have `store-001` (different names) and `store-002` (tenant A only). Each tenant has three approved versions (revisions 1–3) and one draft at revision 4. No store starts with a publication.

| Tenant | Versions |
|---|---|
| tenant-a | mv-a-1 (rev 1, Summer), mv-a-2 (rev 2, Autumn), mv-a-3 (rev 3, Winter), mv-a-4 (rev 4, draft) |
| tenant-b | mv-b-1 (rev 1, Coastal Summer), mv-b-2 (rev 2), mv-b-3 (rev 3), mv-b-4 (rev 4, draft) |

## Example requests

Publish (new → `201`):
```bash
curl -i -X POST http://localhost:3000/stores/store-001/menu-publications \
  -H "Authorization: Bearer fr-a-admin" \
  -H "Idempotency-Key: 2026-12-17-autumn-001" \
  -H "Content-Type: application/json" \
  -d '{"menuVersionId":"mv-a-2","revision":2}'
```

Publish (same key/version → `200` with `"replayed": true`):
```bash
curl -i -X POST http://localhost:3000/stores/store-001/menu-publications \
  -H "Authorization: Bearer fr-a-admin" \
  -H "Idempotency-Key: 2026-12-17-autumn-001" \
  -H "Content-Type: application/json" \
  -d '{"menuVersionId":"mv-a-2","revision":2}'
```

Read current menu:
```bash
curl -i http://localhost:3000/stores/store-001/menu/current \
  -H "Authorization: Bearer reader-a-001"
```

## Endpoints

- `POST /stores/:storeId/menu-publications` — body `{ menuVersionId, revision }`, header `Idempotency-Key` (1–128 chars). Returns `201` (new), `200` (replay), or an error.
- `GET /stores/:storeId/menu/current` — returns `{ storeId, publication }`, where `publication` is `null` or `{ revision, menuVersionId, publishedAt, snapshot }`.

Errors use `{ "error": "<CODE>", "message": "..." }`. Codes: `UNAUTHENTICATED` 401, `FORBIDDEN` 403, `VALIDATION_FAILED` 400, `STORE_NOT_FOUND` / `MENU_VERSION_NOT_FOUND` 404, `STALE_REVISION` / `IDEMPOTENCY_KEY_CONFLICT` 409, `VERSION_NOT_APPROVED` / `REVISION_MISMATCH` 422. Framework errors use the same shape: an unknown route returns `NOT_FOUND` 404, a malformed JSON body returns `VALIDATION_FAILED` 400, and an unexpected failure returns `INTERNAL_ERROR` 500 with no internal detail.

## Known limitations

- SQLite only; schema via TypeORM `synchronize: true` (no migrations). Recreate data with `npm run seed`.
- Single-process lock plus conditional `UPDATE … WHERE revision < :new` and unique `(storeId, idempotencyKey)`. Not a multi-node locking story.
- Test bearer auth only; seed data is fixed (no admin APIs for stores, assignments, or menu authoring).
- Failed publishes do not record an idempotency row (by design—see spec Q2).
- **Run `npm run seed` before starting.** The app creates empty tables on startup, so without seed data every publish returns `STORE_NOT_FOUND`, and every read of a store returns `403` or `404`.
- **Idempotency keys never expire.** Each (store, key) pair is kept forever. A production system would need a retention policy.
- The two-instance test runs both instances in one Node process. It does not prove behaviour across separate OS processes or machines.
- Only the current publication is stored. Publication history is not kept, except in the audit trail, which records each publish but not the snapshot.
- No device authentication: the read endpoint accepts any principal with `menu:read`. Real POS devices need their own credentials.
