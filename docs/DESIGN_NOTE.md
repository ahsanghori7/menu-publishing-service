# Production Design Note

How this iteration extends to a real franchise network. Nothing below is built in the current service.

## 1. Publishing to hundreds of stores

Treat network publish as a **campaign**, not N parallel HTTP calls from the portal. Create one `PublishCampaign` and a `StorePublishJob` per store; each job reuses today’s per-store transaction and idempotency rule, keyed by `(store, campaign)`.

Fan out through a queue (e.g. SQS) so stores fail independently. Job outcomes: `succeeded`, `rejected` (stale / not approved—terminal), or `failed` (transient—retry with backoff, then surface). Campaign status exposes counts and failed store ids for the portal to poll (or stream).

Roll out in waves: pilot → check rejection/error rates → widen. Pause by stopping further wave enqueue. **Rollback is a new publish of an earlier approved version with a higher revision**—revisions never decrease.

**Trade-off:** Queue + campaign adds operational surface versus a synchronous loop, but is the only safe way to get partial failure, progress, and retry without holding portal requests open across hundreds of stores.

## 2. Offline POS devices

Devices keep last applied `(revision, snapshot)`. A push notification is a **hint only**; the device always fetches (or confirms) the current publication. On reconnect it sends its revision; the server returns the current publication or not-modified.

Apply a snapshot only when `serverRevision > localRevision`. Equal or lower revisions are discarded; downloads can be integrity-checked (e.g. content hash) before swap, written atomically on device. That compare still matters after a push: notifications can be duplicated or late, and a tenant DB restore can make the server revision fall behind the device (see §5.1).

**Trade-off:** Poll/fetch as source of truth is slightly higher chatter than push-only delivery, but avoids applying stale or partial menus after flaky connectivity.

## 3. Vue.js portal behaviour

Load current publication (`null` = explicitly unpublished) and the approved version list. On submit, mint **one `Idempotency-Key` per user intent** and reuse it for retries/double-clicks (`200 replayed`). Show revision and `publishedAt` on success; map `STALE_REVISION`, `VERSION_NOT_APPROVED`, and `FORBIDDEN` to concrete messages and keep form state for retry.

Disable the button while in flight. Treat `IDEMPOTENCY_KEY_CONFLICT` as a client bug (same key, different version), not a normal user error. Status UI can show publisher, time, and later device acknowledgement if that data exists.

**Boundary:** The UI may hide actions the user cannot take. That is convenience only. Permission, store scope, approval, and revision order are enforced on every backend request.

## 4. AWS deployment with per-tenant databases

Default: **database per tenant** (RDS/Aurora), with a registry of connection details in Secrets Manager or Parameter Store. Schema-per-tenant on a shared cluster is a cost tier for small tenants, not the isolation model for large ones. Cap pools per tenant; use RDS Proxy if connection churn hurts.

Migrations are versioned and applied **per tenant**. Ship expand → migrate → contract so the app stays compatible with N and N+1 during rollout. Migrate in waves (internal → small → rest). A failed migration marks that tenant only, keeps it on the previous schema (routing/feature flag), alerts, and restores from snapshot/PITR if needed—never block the fleet on one tenant.

Monitor per tenant: publish success/reject rates, latency, stale-revision and idempotency conflicts, rollbacks, pool usage, schema version. Alarm on spikes and tenants stuck behind.

**Trade-off:** DB-per-tenant costs more than a shared schema, but contains blast radius for migration failure, noisy neighbors, and restore—appropriate for franchisor isolation.

## 5. Open gaps to close before go-live

### 5.1 Restores can move a store's revision backwards

**Problem.** A point-in-time restore of a tenant database rewinds its publication rows. A store published at revision 5 after the restore point comes back at revision 3. A device holding revision 5 refuses revision 3 indefinitely, so the store's POS keeps a menu that no longer matches the portal. The audit and request tables rewind too, so the service cannot tell from its own tables what devices have already seen.

**Proposed design: a publication epoch.**
- The tenant generation counter lives **outside** the tenant database (a control-plane table or parameter store). A counter stored inside the database would be rewound by the same restore.
- Every publication records the generation it was made in. Ordering is `(epoch, revision)`, compared lexicographically.
- The restore runbook increments the generation before writes reopen, and stamps each restored publication with the new value.
- Devices store `(epoch, revision)` with each snapshot and apply a download only when it is greater.
- Within one epoch the spec's revision rules apply unchanged. Across epochs the higher epoch wins.

**Fallback if epochs are not built.** After a restore, re-publish each affected store's restored version at `max(known revision) + 1`. The known maximum must come from the control-plane high-water mark, not the tenant database, for the same reason as above. Without it, the fallback can pick a revision devices have already passed.

**Verification.** Restore drill in staging: publish revision 5 after the snapshot time, restore, then check that a device holding `(1, 5)` accepts `(2, 3)` and rejects `(1, 4)`.

### 5.2 Device identity

**In short:** each POS gets its own revocable device credential bound to one store—not a franchisee user token—and maps into the same `menu:read` + store-scope principal the API already enforces.

**Problem.** The read endpoint today accepts any principal with `menu:read`, and the test stub uses franchisee-style user tokens. POS devices should not hold user tokens: those are shared, long-lived, and cannot be revoked for one device without affecting the person.

**Proposed design.**
- **Enrolment.** An admin creates a device record in the control plane, bound to one tenant and one store. The device generates a key pair in secure hardware (Android Keystore, Secure Enclave or TPM). A one-time enrolment code proves the enrolment is intended. The private key never leaves the device.
- **Authentication.** The device signs a token request with its key and receives a short-lived access token (about 15 minutes) with claims `device_id`, `tenant_id`, `store_id`, and scope `menu:read`. Refresh uses the device key, not a password.
- **Authorization.** The device maps to the same `Principal` shape the service uses now, with a `kind: 'device'` marker, permissions `['menu:read']`, and `storeIds: [store_id]`. The access policy does not change. Only the guard that builds the principal changes.
- **Audit.** Log `device_id` on every read, so a lost device's activity can be traced.
- **Revocation.** Revoking the device record blocks refresh immediately, and the current token expires within its TTL. An offline device keeps its last menu until it reconnects and is refused. Menu content is low-sensitivity, so keeping it on the device is acceptable; confirm this with the business.
- **Compromise.** Revoke the device. If the tenant's signing key is suspected, rotate it, which invalidates every token in that tenant.
- **Trade-off.** mTLS binds credentials to the device more strongly, but needs certificate lifecycle infrastructure on every device. Signed device keys with short-lived tokens are the recommended first step.

### 5.3 Idempotency key lifetime

Campaign keys are scoped to `(store, campaign)`. Keep each key longer than the longest retry window the queue allows, then expire it. Scoping to the campaign means a new campaign can publish the same version without conflicting. The current service never expires keys; that must change before go-live.

### 5.4 From SQLite to PostgreSQL

The conditional update (`WHERE revision < :new`) and the unique keys carry over unchanged, and they are the real integrity guarantees. The in-process lock does not: it only serialises one process, so across instances the database must enforce the rule. Add `SELECT ... FOR UPDATE` on the store's publication row only if the conditional update proves too weak under load. Replace `synchronize` with versioned migrations before any tenant uses the schema.
