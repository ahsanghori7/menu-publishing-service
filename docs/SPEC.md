# Menu Publishing – Specification (Iteration 1)

**Objective.** Publish an approved menu version to one store so POS can load the correct menu—without cross-tenant leakage, revision regression, or duplicate publications from retries.

**Actors.** Franchisor with `menu:publish` (own tenant, in-scope stores) · store reader (`menu:read`, assigned stores) · unauthorized tenant member · principals in other tenants (separate database).

**Main flow.** `POST /stores/:storeId/menu-publications` (`Idempotency-Key`, `menuVersionId`, `revision`) → authenticate → resolve tenant from principal → enforce permission and store scope → validate store and approved version → require revision strictly greater than current → atomically write publication, idempotency record, and audit entry. Read via `GET /stores/:storeId/menu/current`.

**Success criteria.** Newer approved publish → `201`. Identical retry → `200` with `replayed: true`, no new audit/idempotency row. Same key, different version → `409`. Equal/older/missing revision never changes current publication. Readers see only assigned stores. Same store id across tenants stays isolated. Drafts are never returned.

## Clarification questions and assumptions

1. **Is `revision` on the version, the request, or both?** Assumed both: the version owns an immutable revision; the request repeats it. Mismatch → `422 REVISION_MISMATCH`.
2. **Does a failed attempt consume its idempotency key?** Assumed no. Only successful publishes are recorded, so a retry after failure is evaluated afresh.
3. **Is the idempotency key scoped per store or per tenant?** Assumed per `(storeId, key)` within the tenant database. The same key may publish different stores; conflict applies only when the same store reuses the key with a different version.

## API contract

Auth (test stub): `Authorization: Bearer <principal id>`.

| Endpoint | Success | Errors |
|---|---|---|
| `POST /stores/:storeId/menu-publications` body `{menuVersionId, revision}` + `Idempotency-Key` | `201` new, `200` replay (`replayed: true`) | `400` validation, `401`, `403`, `404` store/version, `409` `STALE_REVISION` / `IDEMPOTENCY_KEY_CONFLICT`, `422` `VERSION_NOT_APPROVED` / `REVISION_MISMATCH` |
| `GET /stores/:storeId/menu/current` | `200` `{storeId, publication}` (`publication` null or snapshot payload) | `401`, `403`, `404` |

Field detail: [README](../README.md#endpoints).

## Domain model

`Store` · `MenuVersion` (revision, approved/draft status, immutable snapshot) · `StorePublication` (one row per store) · `PublishRequest` (unique on `storeId` + `idempotencyKey`) · `AuditEntry` (append-only). Status values are application constants—no DB enums or CHECK rules.

## Authorization and failure behaviour

- Tenant is taken from the principal and selects the tenant database; clients cannot override it.
- Publish: `menu:publish` + store in scope. Read: `menu:read` + store in scope.
- Per-(tenant, store) in-process serialisation; conditional `UPDATE … WHERE revision < :new`; unique keys as the integrity backstop.
- Publication, idempotency record, and audit entry commit or roll back together.

## Scope

**In:** single-store publish and read, authorization, idempotency, stale-revision rejection, atomic writes, two seeded tenant databases, test auth stub, automated tests.

**Deferred:** real IdP, store-assignment admin, multi-store fan-out, PostgreSQL row locks, migrations, menu authoring, offline POS sync (see design note).

**Acceptance:** `npm test` passes against real SQLite; isolation, authz, idempotency, stale revision, and rollback cases are covered; responses never include draft or cross-tenant data.
