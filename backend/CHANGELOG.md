# Changelog

All notable changes to the backend are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.9.0] - 2026-11-18

### Added

- **Tenant business settings.** A system-authored catalogue
  (`setting_definitions`) that every business carries its own editable
  copy of (`tenant_business_settings`), with a backfill for businesses
  that predate a definition (`settings-sync`). Until now a business's
  configuration was eight fixed tables; adding a new setting meant a
  migration and a screen.
- The per-business row **duplicates** label, type and rules from the
  definition rather than joining to it. A definition may later be
  re-worded or retired, and an already-configured business must keep
  rendering and validating against the terms it was set up with. Every
  read path queries only `tenant_business_settings`;
  `settingDefinitionId` is provenance, not a lookup.
- `SettingValueType` with 15 members. The existing
  `AppSettingDataType` is untouched - the two stores are separate, and
  only the per-type checks are shared.
- `POST /system/settings-sync` is **insert-only, matched by
  settingKey**: it never overwrites a value and never refreshes a label
  on a row that exists, which is the above decision in force. `dryRun`
  reports what it would insert.
- `src/common/utils/setting-value.util.ts`: one
  `validateSettingValue(valueType, value, rules?)` returning a message
  or null, used by the definition DTOs and by every value write.
  `app_settings` now delegates its nine overlapping type checks to the
  same function instead of keeping a second copy.
- 9 permissions, 118 -> 127 across 26 modules: `setting-definitions`
  (4), `tenant-business-settings` (3), `settings-sync` (run, logs).
  Tenant roles receive `tenant-business-settings:view|update` only -
  a tenant edits values, never the catalogue.
- A small seeded catalogue in the shared bootstrap (time zone, date
  format, currency, customer code generation/prefix/next number, two
  tax defaults), so the feature is not an empty screen on a fresh
  install. `npm run seed` on an existing instance adds definitions and
  backfills businesses, alongside the permission sync it already does.

### Changed

- **`tenant-business.service.create` now runs in a transaction**, and
  copies the setting defaults down inside it. A business whose settings
  rows failed to write would render an empty screen and break any code
  reading a setting by key, with nothing to say why; rolling the
  business back is the honest failure.
- Encrypted values are masked to `''` on every response, and a blank
  submitted value means **unchanged**, not cleared - on the batch path
  as well as the single one. Encrypting `''` would destroy a working
  credential and only surface later as an unrelated failure.
  Consequence, deliberate: an encrypted setting cannot be cleared
  through the API.
- Turning `isEncrypted` on is **refused** once businesses hold copies.
  Their values are plain text, and the read path would hand them to
  `decryptValue`, so the setting would stop loading for every business
  at once with a decryption error as the only clue.

### Fixed

Two gaps carried by the implementation this was ported from, closed
here rather than ported:

- **The FILE path check reached the batch update.** There it guards the
  single-row system update and is absent from the tenant batch update -
  the path tenants actually save file settings through - so `../` or
  another business's path was stored verbatim. The check now lives
  inside `validateSettingValue`, which every write path already calls,
  so there is no second place to forget it.
- **The tenant batch accepts `tenantBusinessId`.** There the GET names
  a business while the PATCH that saves the same screen resolves one
  with `findFirst` and no ordering, so a user mapped to several reads
  one business and writes another. Both now go through the same
  `resolveBusiness`, which refuses to guess.
- A sync no longer writes a `SKIPPED` row per definition per business.
  That is `definitions x businesses` rows on every run, burying the
  insertions and failures worth reading; the count is in the response.
- `autoSyncToExistingTenants` backfills **that one definition** with
  the acting user recorded, rather than re-running a full cross-tenant
  sync of the whole catalogue with no actor.


## [1.8.0] - 2026-11-18

### Added

- **API keys** (`src/api-keys/`): machine credentials for external
  applications, as a **fifth global guard** placed before the session
  guards so an unknown client is rejected without the cost of resolving
  a user and its role permissions. System CRUD at `/system/api-keys`
  and tenant self-service at `/tenant/api-keys` (list, view, create,
  update, rotate, revoke), six new `api-keys:*` permissions, all of
  them tenant-visible.
  - `ApiKeyGuard` **fails closed**: every route needs a valid key
    unless it carries the new `@SkipApiKey()`. Four routes do, each
    because the caller cannot present one - `system/setup/*`,
    `system/health`, `public/site/allowed` (Caddy's TLS check is a bare
    GET that cannot set headers) and `public/site/resolve`.
  - `@SkipApiKey()` and `@Public()` are **different axes**: one skips
    the key, the other the JWT.
  - Token shape `crm_<type>_<8 hex>.<secret>`, with the public prefix
    as the unique lookup column. Only a **SHA-256** hash of the secret
    is stored - deliberately not Argon2id, because the secret is 32
    bytes of CSPRNG output with no guess space for a slow KDF to
    protect, and verification runs on every request where a slow hash
    would be a CPU-exhaustion lever.
  - A key is always a **subset of its issuer**, enforced server-side
    because the scope list arrives in the request body. On a business
    key the stored scopes are also intersected with the owning role's
    *current* permissions at verify time, so revoking a permission from
    a role narrows every key that leaned on it on the next request.
  - No `EXPIRED` status member: expiry is derived from `expiresAt` and
    the clock in every response rather than stored as a second source
    of truth. Revoking scrubs the stored hash outright, so the row
    cannot authenticate again even if a future query forgets the status
    check. Usage stamps are fire-and-forget and throttled to once a
    minute per key, so `usageCount` is sampled rather than exact.
- **API key scope templates** (`src/api-key-scope-templates/`): named
  scope bundles, with five `api-key-scope-templates:*` permissions.
  System-authored only; the tenant surface is read-only and gated on
  `api-keys:create`, since that list exists only to fill the key form.
  `GET permission-catalogue` returns the catalogue unpaged, because the
  ordinary permission list caps at 100 and a silently truncated
  catalogue produces templates missing scopes nobody noticed were
  absent. Removing a template never changes a key already issued from
  it - a template is a shortcut at creation time, not a live link.
- **The setup wizard issues the console's own API key**, so there is no
  env var to configure and nothing to keep in step between two files.
  `bootstrapInstance()` creates it in the same transaction as the first
  admin - an instance with an account but no console key would sign in
  and then 401 on everything - and stores the whole token encrypted in
  `app_settings['console.api_key']`.
  `GET /system/setup/status` serves it back at run time, so a reissued
  key is picked up on the console's next load with no rebuild. It is
  served unauthenticated because the console is a public web app that
  cannot hold a secret the browser does not see: a key states which
  *application* is calling, and every console route still requires a
  session and its permissions.
- **`npm run console-key`** (`node dist/prisma/console-key.js` in the
  image) reissues it, for an instance that predates the key
  requirement, one whose console key was revoked, or one whose
  encryption key changed. `npm run seed` also issues one when missing,
  so the upgrade path is the same command as for a new permission.
- **`src/common/utils/encryption.util.ts`**: AES-256-GCM with
  `SETTINGS_ENCRYPTION_KEY` (64 hex). **Optional** - when unset the key
  is derived from `JWT_ACCESS_SECRET` by HKDF, so a fresh install needs
  no file edited before the wizard can run. Documented consequence:
  with the fallback, rotating `JWT_ACCESS_SECRET` makes every stored
  encrypted value unreadable.
- **Reserved app settings.** `console.api_key` is excluded from the App
  Settings list and single-row reads, and refused by create: it holds a
  live credential, so listing it would put one on screen and editing it
  through a text box would lock the console out of its own API.
- **Tenant business domains** (`src/site/`, `src/tenant-business-domains/`):
  the endpoint the Caddy edge was already asking for.
  `GET public/site/allowed` answers its on-demand TLS check (200/404,
  guarded by `EDGE_ASK_KEY` compared in constant time) and
  `GET public/site/resolve` tells the console's root page which portal
  a hostname serves. Hostnames are normalized on write *and* on lookup,
  the domain list is cached 15s and invalidated on save, and every
  refusal is logged with what to do about it - a refusal otherwise
  reaches the browser only as `ERR_SSL_PROTOCOL_ERROR`. Five
  `tenant-business-domains:*` permissions, system-admin only.
- **`syncPermissionsAndGrants()`** in the shared bootstrap, and
  `prisma/seed.ts` now calls it on an already-initialized instance
  instead of returning early. `npm run seed` is therefore an idempotent
  permission sync - without which a running instance would never
  receive new permission rows and every new UI would 403 with no
  obvious cause.

### Changed

- The permission catalogue is **118 keys across 23 modules**, up from
  107 across 21.
- The guard chain is now `DeviceAwareThrottlerGuard` ->
  `DeviceHeaderGuard` -> `ApiKeyGuard` -> `JwtAuthGuard` ->
  `PermissionsGuard`.
- `DeviceAwareThrottlerGuard` reads the **raw** `x-device-type` header
  rather than `request.deviceType`: it runs before `DeviceHeaderGuard`,
  so that property is not set yet. It is a capacity knob and not a
  security control - the value is client-supplied.

### Security

- `TenantBusinessDomain` is **hard-deleted**, the one documented
  exception to the soft-delete convention: a soft-deleted row would keep
  holding the unique hostname and block a legitimate re-claim.
  `enabled` covers turning one off without losing it.
- Domain CRUD is **system-admin only**, with no tenant self-service
  twin. Letting a tenant claim arbitrary hostnames would let them assert
  ownership of a name they do not control and have the edge request a
  certificate for it.
- Creating a domain refuses any hostname in `SYSTEM_PORTAL_HOSTS` -
  without that check an admin could point the console's own domain at a
  tenant portal and lock themselves out.

## [1.7.0] - 2026-11-17

### Changed

- **PostgreSQL only.** `prisma/schema.prisma` now declares
  `provider = "postgresql"`, and `AppSetting.value` moved from the
  MySQL-only `@db.LongText` to `@db.Text` — the single type that
  blocked the switch. MySQL is no longer supported, and the
  documentation-only `DATABASE_PROVIDER` env var (read by nothing) is
  gone.
- **Case-insensitive matching restored.** MySQL's default collation made
  `LIKE` and unique lookups case-insensitive; Postgres does not. All 68
  `contains:` list filters across 16 services now pass
  `mode: 'insensitive'`, as do the login lookups and the
  username/email uniqueness checks — so `Admin` and `admin` still
  cannot coexist, and searching `JOHN` still finds `john`.
- **Bootstrap creates exactly one role**, `SYSTEM_SUPER_ADMIN`, holding
  all 102 permissions, replacing the former `SUPER_ADMIN` /
  `SYSTEM_USER` / `TENANT_ADMIN` trio. A tenant-visible `TENANT_ADMIN`
  is optional and off by default. Neither guard has a super-admin
  bypass, so the role holds every grant for real.
- `getBrandingPublic()` now prefers the DB `app.name` row over the
  `APP_NAME` env var. It previously ignored the row entirely, which
  made the app name deploy-time-only and left the App Settings page
  writing a value nothing displayed.
- `main.ts` binds `0.0.0.0` explicitly, registers
  `enableShutdownHooks()` so SIGTERM from `docker stop` closes Prisma
  connections cleanly, and warns when `CORS_ORIGINS` is empty instead
  of silently disabling CORS.
- `prisma` moved from `devDependencies` to `dependencies`, so
  `prisma migrate deploy` works in an image built with
  `npm ci --omit=dev`.

### Added

- **Docker**: multi-stage `Dockerfile` (`dev` and `prod` targets) on
  `node:22-bookworm-slim`, `docker/entrypoint.sh` (composes
  `DATABASE_URL` from `POSTGRES_*` and applies migrations on boot),
  `.dockerignore`, and the Docker keys in `.env.example`. Compose is
  split into per-service stacks under `docker/data/` and
  `docker/services/`, aggregated by the repository-root
  `docker-compose.yml` via `include:`. The database name has a single
  source of truth in `POSTGRES_DB`.
- **Prisma migrations**: the project previously had no migration history
  and relied on `prisma db push`. A Postgres baseline now lives in
  `prisma/migrations/` and containers apply it with `migrate deploy`.
- **First-run setup API** (`src/setup/`): `GET /system/setup/status`,
  `POST /system/setup/logo`, `POST /system/setup/initialize`. Public but
  permanently `409` once a system user exists. `initialize` runs in one
  transaction (password hashed beforehand, so argon2 never holds it
  open), so a failure cannot leave a half-initialized instance.
- **Health endpoint**: `GET /api/v1/system/health` returning
  `{ status, db }`, backing the Docker healthcheck.
- **Boot-time env validation** (`src/config/env.validation.ts`): a Zod
  schema wired into `ConfigModule`. Rejects short or placeholder JWT
  secrets, a non-Postgres `DATABASE_URL`, an empty `CORS_ORIGINS`, and
  missing `S3_*` when `STORAGE_DRIVER=s3`.
- **Shared RBAC bootstrap**: the permission catalogue moved out of
  `prisma/seed.ts` into `src/common/constants/permissions.ts`, and the
  bootstrap itself into `src/common/bootstrap/bootstrap.ts`. The seed
  and the setup wizard now share one implementation, so they cannot
  drift.

### Removed

- **`POST /system/register`** and its DTO and service method. It was
  `@Public()` and made whoever registered first a `SUPER_ADMIN` — an
  open installer that stayed open forever. The setup wizard owns first
  admin creation, and `POST /system/users`
  (`system-users:create`) already handled authenticated creation.
- The seeded `app.logo_path` pointing at a gitignored file, which gave
  every fresh clone a broken logo. The wizard writes it only when a
  logo is actually uploaded.


## [1.6.0] - 2026-07-13

### Fixed

- **Tenant Mail Config**: tenant self-service `POST /tenant/mail-config`
  now rejects a second config with a 400 (`Only one mail config is
  allowed per account...`) if the caller's business already has a
  non-deleted one — previously nothing stopped a tenant from creating
  several, even though only one was ever actually used to send mail.
  System-admin creation (`POST /system/tenant-mail-config`) is
  unaffected and still allows multiple.

## [1.5.0] - 2026-07-09

### Added

- **Tenant Customers** (`tenant_customers`): the largest dual-surface
  resource yet — customer records scoped to a tenant business, with a
  cascading Place → Street picker (`tenantPlaceId` optional,
  `tenantStreetId` optional but must belong to the chosen place), KYC/tax
  fields, four notification/access flags, and a map-pickable
  latitude/longitude. Nine permissions (not the usual six): `create`,
  `view`, `update`, `delete`, `view_deleted`, `restore`, `export`,
  `import`, `change_status`.
  - `GET /system/tenant-customers/deleted` (and the tenant-scoped twin)
    is the only way to see soft-deleted rows — the normal `GET` list
    always excludes `DELETED` regardless of any `status` query param,
    gated by the new `view_deleted` permission instead of `view`.
  - `PATCH .../:id/status` changes status to `ACTIVE`/`INACTIVE`/`BLOCKED`
    only, kept separate from the full `PATCH` update and from
    delete/restore.
  - `GET .../export` streams a CSV of the current filtered list;
    `POST .../import` accepts a CSV upload and validates each row
    independently — a bad row is skipped and reported by row number
    rather than aborting the whole batch.
- **Tenant Uploads** (`POST /tenant/uploads`): a generic tenant-scoped
  file upload endpoint (mirrors the system `/system/uploads`), gated only
  by a valid tenant JWT (no extra permission) so any authenticated tenant
  user can upload a customer photo or ID-proof file and get back a
  storage path.
- **App Settings redesign** (`app_settings`): replaced the fixed-shape
  `AppSettings` branding singleton with a generic typed key-value store —
  `key` (unique), `dataType` (`STRING`/`TEXT`/`INTEGER`/`DECIMAL`/
  `BOOLEAN`/`JSON`/`DATE`/`DATETIME`/`TIME`), `value` (validated against
  `dataType` on write), `description`, soft-delete `status`. `key` and
  `dataType` are immutable after creation.
  - `GET /system/app-settings/public/branding` replaces the old
    `GET /system/settings` — same public, unauthenticated
    `{ appName, logoPath }` response shape, now backed by the `app.name`
    and `app.logo_path` keys internally so nothing downstream had to
    change.
  - Full CRUD + restore under `/system/app-settings`, plus
    `GET .../key/:key` (look up a setting by its key) and
    `POST .../logo` (upload/replace the app logo, upserting the
    `app.logo_path` row).
  - The existing branding row's values were carried forward as the first
    two seeded rows rather than lost in the schema change.

### Changed

- Permission module `system-settings` (`view`/`update`) replaced by
  `app-settings` (`create`/`view`/`update`/`delete`/`list`/`restore`).

## [1.4.0] - 2026-07-08

A tenant-facing portal and a full set of business-scoped resources, all
following the same dual-surface pattern established here: one Prisma
model + one shared service, exposed through a system-admin controller
(unrestricted) and a tenant self-service controller (scoped to the
caller's own mapped business), sharing one permission-key namespace.

### Added

- **Tenant portal & auth**: a parallel tenant-facing auth audience, fully
  namespaced so a tenant session and a system-admin session coexist in the
  same browser — `TenantJwtStrategy` (`jwt-tenant`), its own
  `tenant_refresh_tokens` table, distinct cookie names
  (`tenant_refresh_token`/`tenant_csrf_token`), and a separate
  `@RequireTenantPermissions`/`TenantPermissionsGuard` pair (own metadata
  key, never evaluated by the system `PermissionsGuard`). `POST
  /tenant/login`, `/tenant/refresh`, `/tenant/logout`, `GET /tenant/me`,
  `GET /tenant/dashboard`. Seeded `tenant-dashboard:view` permission and a
  default `TENANT_ADMIN` role (`visibleToTenants`).
- **"Login as" impersonation**: `POST /system/tenant-users/:id/login-as`
  issues a tenant session for a given tenant user without their password
  (`tenant-users:login-as` permission), for system-admin support use.
- **Tenant Business** (`tenant_business`): full CRUD + restore, contact/
  address fields, optional logo, `isParentBusiness` flag, filtering by
  `status`/`country`/`isParentBusiness` and sorting. Tenant self-service
  surface added later for a caller to view/update their own business
  profile (`isParentBusiness`/`status` stay system-admin-only).
- **Tenant Mapped Business** (`tenant_mapped_business`): links a tenant
  user to a business (unique per tenant user — one business at a time),
  list/view/create/update/delete/restore.
- **Tenant Account** self-service (`tenant-account:view/update`): tenant
  users manage their own name/username/email/phone/password/avatar.
- **Tenant Tax Types** (`tenant_tax_types`): `taxName`, `calculationType`
  (PERCENTAGE/FIXED), `value`, `description`.
- **Tenant Payment Modes** (`tenant_payment_modes`): adds an `isSystem`
  flag (never client-settable) that protects system-seeded rows from
  tenant edit/delete on both controllers.
- **Tenant Income & Expense Categories** (`tenant_in_ex_categories`,
  originally shipped as `tenant_expense_categories`): adds a `type`
  (INCOME/EXPENSE) and a frontend-derived `inExCode`.
- **Tenant Business Branches** (`tenant_business_branches`): branch name,
  contact, address, description.
- **Tenant Network Providers** (`tenant_network_providers`): `type` ENUM
  (CABLE_TV/ISP/IPTV/OTHERS), name, contact, address (only name/type
  required).
- **Tenant Mail Config** (`tenant_mail_config`): SMTP settings
  (`mailHost`/`mailPort`/`mailUsername`/`mailPassword`/`mailEncryption`/
  `fromMailAddress`/`fromMailName`). `mailPassword` is write-only — reads
  return a `hasPassword` boolean instead. `POST .../:id/test-email`
  (`tenant-mail-config:test`) sends a real test email via nodemailer and
  surfaces SMTP errors. No restore endpoint (soft-delete only, per spec).
- **System Settings / SaaS customization**: an `AppSettings` singleton
  (`appName`, `logoPath`) with a public unauthenticated `GET` (so the
  branding can render anywhere) and a permission-gated `PATCH` +
  logo-upload for system admins (`system-settings:view/update`).
- **Tenant Places** (`tenant_places`): `placeName`, `remark`, and
  `latitude`/`longitude`/`radiusMeters` for geofencing.
- **Tenant Streets** (`tenant_streets`): scoped to a business and a place
  within it (server-validated so a street's place must belong to its
  business); a unique 3-letter `streetCode` per business.
- **Tenant Users self-service** (`/tenant/users`): tenant admins manage
  the users mapped to their own business, reusing the existing
  `tenant-users:{create,read,update,delete}` permission keys — creating a
  user auto-maps it to the caller's business, and callers can't delete
  their own account. New `tenant-users:view` permission gates a read-only
  detail view (additive; doesn't change any existing route's required
  permission).
- `backend/scripts/free-port.js`: frees port 4000 before `npm run dev` /
  `start:dev` (wired as `predev`/`prestart:dev`), so a leftover
  `node dist/src/main` instance no longer blocks the dev server with
  `EADDRINUSE`.

### Changed

- Tenant-scoped Payment Mode / Income & Expense Category listings now
  treat `isSystem: true` rows as global defaults, visible to every tenant
  user regardless of which business they're mapped to.
- `tenant_mapped_business` restricted to one active business per tenant
  user (unique constraint changed from a composite key to `tenantUserId`
  alone); create/update simplified to a single `tenantBusinessId`.

### Fixed

- Payment Modes: `isSystem` rows could still be **edited** even though
  delete was already blocked — update is now guarded too.
- A permission-rename cleanup (`tenant-expense-categories` →
  `tenant-in-ex-categories`) left orphaned `RolePermission` rows pointing
  at deleted permission ids, crashing tenant login's nested permission
  include; removed the orphaned rows directly.
- Mail config: SMTP port 465/2465 (implicit TLS, e.g. Resend) combined
  with `mailEncryption=NONE` dropped the connection before the handshake
  — these ports now force `secure: true` regardless of the stored
  encryption value.

## [1.3.0] - 2026-07-06

### Added

- Tenant Business CRUD module (`tenant_business` table): full REST CRUD
  (`GET/POST /system/tenant-business`, `GET/PATCH/DELETE
  /system/tenant-business/:id`) plus `PATCH
  /system/tenant-business/:id/restore` — the first soft-delete
  restore/undelete capability in the codebase.
- Six granular RBAC permissions seeded for the new module:
  `tenant-business:{create,view,update,delete,list,restore}` — the first
  resource to split `list`/`view` into separate permissions instead of a
  single `read`, and the first with a `restore` action.
- The list endpoint supports `status`, `country`, and `isParentBusiness`
  filters plus `sortBy`/`sortOrder` sorting (module-local
  `TenantBusinessListQueryDto`) — the first list endpoint in the codebase
  to go beyond the shared `page`/`limit`/`search` contract.

## [1.2.0] - 2026-07-06

### Added

- `API_VERSION` environment variable drives URI-based API versioning end
  to end. `main.ts` reads it into `app.enableVersioning({ defaultVersion })`
  instead of a hardcoded `'1'`, and every controller's `@Controller()`
  decorator now omits its own `version` so they all inherit the env-driven
  default — one place to bump when a `v2` is needed.
- Every Swagger `@ApiResponse` across all six controllers now includes a
  `schema: { example: {...} }` showing the actual JSON response shape
  (built from the real service/`select` fields, not guessed), so
  `/docs` renders a concrete example for logins, CRUD reads/writes,
  dashboard stats, and uploads instead of just a status code + description.

## [1.1.0] - 2026-07-06

### Fixed

- `roles.service.ts`: role deletion and the role list's user count included
  soft-deleted (`status: DELETED`) `system_users` rows in the `_count`
  aggregation. A role could stay permanently blocked from deletion even
  after its only assigned user was removed. The relation count is now
  scoped with `where: { status: { not: 'DELETED' } }` on both `findAll`
  and `remove`.

## [1.0.0] - 2026-07-06

### Added

- Initial NestJS + Prisma + MySQL backend scaffold.
- Database schema: `permissions`, `roles`, `role_permissions`,
  `system_users`, `refresh_tokens` — UUIDv7 primary keys, unique
  human-readable `systemCode`, UNIX-timestamp audit columns, soft deletes
  via `status`. Schema is engine-portable (MySQL now, PostgreSQL-ready).
- Authentication via Passport.js: `POST /system/login`, `/system/register`,
  `/system/refresh` (rotating refresh token), `/system/logout`,
  `GET /system/me`. JWT access tokens (15 min) + httpOnly refresh cookie
  (7 days, SHA-256 hash stored server-side).
- Role-based access control: `@RequirePermissions()` decorator + global
  `PermissionsGuard`, resolved per-request from the user's role.
- Full CRUD REST endpoints for permissions, roles, and system users,
  plus `/system/dashboard` stats and `/system/uploads`.
- Zod request validation via `nestjs-zod`, surfaced in Swagger.
- Security: Argon2id password hashing, helmet security headers, CORS
  allow-list, rate limiting (global + stricter login/register throttle),
  CSRF double-submit protection on cookie-based endpoints, mandatory
  `x-device-type` header, Prisma parameterized queries.
- Driver-based file storage: `STORAGE_DRIVER=local|s3`; only the file
  path is persisted, never a URL.
- Swagger/OpenAPI documentation at `/docs` for every endpoint.
- URI-based API versioning (`/api/v1/...`).
- Seed script for system permissions, `SUPER_ADMIN`/`SYSTEM_USER` roles,
  and a default super admin account.

[Unreleased]: ../../compare/backend-v1.6.0...HEAD
[1.6.0]: ../../compare/backend-v1.5.0...backend-v1.6.0
[1.5.0]: ../../compare/backend-v1.4.0...backend-v1.5.0
[1.4.0]: ../../compare/backend-v1.3.0...backend-v1.4.0
[1.3.0]: ../../compare/backend-v1.2.0...backend-v1.3.0
[1.2.0]: ../../compare/backend-v1.1.0...backend-v1.2.0
[1.1.0]: ../../compare/backend-v1.0.0...backend-v1.1.0
[1.0.0]: ../../releases/tag/backend-v1.0.0
