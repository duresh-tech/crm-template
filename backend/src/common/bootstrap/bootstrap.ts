/**
 * Shared first-run bootstrap.
 *
 * Both entry points use this one implementation so they cannot drift:
 *   - the setup wizard  (POST /api/v1/system/setup/initialize)
 *   - the seed script   (npm run seed / node dist/prisma/seed.js)
 *
 * These are plain functions with no Nest decorators, so `prisma/seed.ts` can
 * import them directly (backend/tsconfig.json includes both `src/**` and
 * `prisma/**`).
 *
 * Deliberate design notes:
 *   - "Is this instance initialized?" is `systemUser.count() > 0`, NOT a flag
 *     row in app_settings. The generic App Settings store is editable through
 *     the admin UI (app-settings:update / :delete), so a flag there could be
 *     removed to re-open the installer. A user count cannot be forged.
 *   - Password hashing happens OUTSIDE the transaction (callers pass a
 *     ready-made hash). argon2id can take ~1s on a cpu-limited container,
 *     which is long enough to matter against Prisma's transaction timeout.
 *   - SYSTEM_SUPER_ADMIN must physically hold every permission row: neither
 *     PermissionsGuard nor TenantPermissionsGuard has a super-admin bypass,
 *     and jwt.strategy.ts re-resolves permissions from role_permissions on
 *     every request.
 */
import { Prisma } from '@prisma/client';
import {
  APP_LOGO_PATH_KEY,
  APP_NAME_KEY,
  PERMISSION_CATALOGUE,
  REMOVED_PERMISSION_MODULES,
  SETUP_COMPLETED_AT_KEY,
  SYSTEM_SUPER_ADMIN_ROLE_KEY,
  SYSTEM_SUPER_ADMIN_ROLE_NAME,
  TENANT_ADMIN_ROLE_KEY,
  TENANT_ADMIN_ROLE_NAME,
  TENANT_ROLE_PERMISSION_KEYS,
} from '../constants/permissions';
import { newId, newSystemCode, now } from '../utils/id.util';

/**
 * Accepts either a PrismaClient or a `$transaction` client -- PrismaClient
 * satisfies TransactionClient structurally.
 */
export type PrismaLike = Prisma.TransactionClient;

export interface BootstrapAdminInput {
  fName: string;
  username: string;
  email: string;
  /** Pre-computed argon2id hash. Never a plaintext password. */
  passwordHash: string;
}

export interface BootstrapInput {
  admin: BootstrapAdminInput;
  appName: string;
  /** Storage-relative path, or null to leave branding logo-less. */
  logoPath?: string | null;
  /**
   * Also create a tenant-visible role. Without one, TenantUsersService has no
   * assignable role (it requires visibleToTenants=true) and the whole tenant
   * portal is unreachable.
   */
  createTenantRole?: boolean;
}

export interface BootstrapResult {
  userId: string;
  username: string;
  email: string;
  roleKey: string;
  permissionCount: number;
  tenantRoleCreated: boolean;
}

/** Thrown when bootstrap is attempted on an already-initialized instance. */
export class AlreadyInitializedError extends Error {
  constructor() {
    super('This instance is already initialized');
    this.name = 'AlreadyInitializedError';
  }
}

/** True once at least one system user exists. */
export async function isInitialized(db: PrismaLike): Promise<boolean> {
  return (await db.systemUser.count()) > 0;
}

/**
 * Drop permission rows for modules that no longer exist.
 *
 * role_permissions are deleted explicitly rather than relying on the DB-level
 * cascade: this project spent a long time on `prisma db push`, which does not
 * reliably (re)apply ON DELETE CASCADE to an existing foreign key, so orphan
 * rows could survive and break any role -> role_permissions -> permission join.
 */
export async function cleanupRemovedPermissions(db: PrismaLike): Promise<number> {
  let removed = 0;
  for (const moduleName of REMOVED_PERMISSION_MODULES) {
    const stale = await db.permission.findMany({
      where: { moduleName },
      select: { id: true },
    });
    if (stale.length === 0) continue;
    await db.rolePermission.deleteMany({
      where: { permissionId: { in: stale.map((p) => p.id) } },
    });
    const { count } = await db.permission.deleteMany({ where: { moduleName } });
    removed += count;
  }
  return removed;
}

/**
 * Insert any missing permissions and return a key -> id map of all of them.
 * One createMany instead of 107 sequential upserts.
 */
export async function syncPermissions(db: PrismaLike): Promise<Map<string, string>> {
  const timestamp = now();

  await db.permission.createMany({
    data: PERMISSION_CATALOGUE.map((p) => ({
      id: newId(),
      systemCode: newSystemCode('PRM'),
      displayName: p.displayName,
      moduleName: p.moduleName,
      permissionKey: p.permissionKey,
      description: p.description,
      isSystem: true,
      status: 'ACTIVE' as const,
      createdAt: timestamp,
      updatedAt: timestamp,
    })),
    skipDuplicates: true,
  });

  const rows = await db.permission.findMany({
    select: { id: true, permissionKey: true },
  });
  return new Map(rows.map((r) => [r.permissionKey, r.id]));
}

/**
 * Bring an ALREADY-INITIALIZED instance up to date with the catalogue.
 *
 * `bootstrapInstance` only runs on a fresh database, so without this a
 * permission added after setup would never reach a running install: the rows
 * would be missing, SYSTEM_SUPER_ADMIN would not hold them, and every screen
 * behind a new key would 403 with nothing in the logs to explain it.
 *
 * Idempotent, so `npm run seed` doubles as a "sync permissions" command.
 */
export async function syncPermissionsAndGrants(db: PrismaLike): Promise<{
  removed: number;
  added: number;
  granted: number;
}> {
  const removed = await cleanupRemovedPermissions(db);

  const before = await db.permission.count();
  const keyToId = await syncPermissions(db);
  const added = (await db.permission.count()) - before;

  // Back-fill the super-admin role. Without this the rows exist but nobody
  // holds them, which looks identical from the UI.
  const role = await db.role.findUnique({
    where: { roleKey: SYSTEM_SUPER_ADMIN_ROLE_KEY },
    select: { id: true },
  });

  let granted = 0;
  if (role) {
    const held = new Set(
      (
        await db.rolePermission.findMany({
          where: { roleId: role.id },
          select: { permissionId: true },
        })
      ).map((row) => row.permissionId),
    );
    const missing = [...keyToId.values()].filter((id) => !held.has(id));
    if (missing.length > 0) {
      const timestamp = now();
      await db.rolePermission.createMany({
        data: missing.map((permissionId) => ({
          roleId: role.id,
          permissionId,
          createdAt: timestamp,
        })),
        skipDuplicates: true,
      });
      granted = missing.length;
    }
  }

  return { removed, added, granted };
}

/** Create a role and grant it the given permissions. */
async function createRole(
  db: PrismaLike,
  roleKey: string,
  displayName: string,
  permissionIds: string[],
  visibleToTenants: boolean,
): Promise<string> {
  const timestamp = now();
  const role = await db.role.create({
    data: {
      id: newId(),
      systemCode: newSystemCode('ROL'),
      roleKey,
      displayName,
      isSystem: true,
      visibleToTenants,
      status: 'ACTIVE',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  });

  if (permissionIds.length > 0) {
    await db.rolePermission.createMany({
      data: permissionIds.map((permissionId) => ({
        roleId: role.id,
        permissionId,
        createdAt: timestamp,
      })),
      skipDuplicates: true,
    });
  }

  return role.id;
}

/**
 * Initialize a fresh instance. Run inside a transaction by the caller:
 *
 *   await prisma.$transaction((tx) => bootstrapInstance(tx, input), { timeout: 20_000 })
 *
 * Throws AlreadyInitializedError if a system user already exists.
 */
export async function bootstrapInstance(
  db: PrismaLike,
  input: BootstrapInput,
): Promise<BootstrapResult> {
  // Re-check inside the transaction: this is what closes the race between two
  // concurrent calls to the public setup endpoint.
  if (await isInitialized(db)) throw new AlreadyInitializedError();

  await cleanupRemovedPermissions(db);
  const keyToId = await syncPermissions(db);
  const allPermissionIds = [...keyToId.values()];

  const superAdminRoleId = await createRole(
    db,
    SYSTEM_SUPER_ADMIN_ROLE_KEY,
    SYSTEM_SUPER_ADMIN_ROLE_NAME,
    allPermissionIds,
    // Never tenant-visible: a tenant user holding this role would sign into
    // the tenant portal with every system-level permission.
    false,
  );

  let tenantRoleCreated = false;
  if (input.createTenantRole) {
    const tenantPermissionIds = TENANT_ROLE_PERMISSION_KEYS.map((key) => keyToId.get(key)).filter(
      (id): id is string => Boolean(id),
    );
    await createRole(
      db,
      TENANT_ADMIN_ROLE_KEY,
      TENANT_ADMIN_ROLE_NAME,
      tenantPermissionIds,
      true,
    );
    tenantRoleCreated = true;
  }

  // Lowercase the stored identity. Postgres is case-sensitive where MySQL's
  // collation was not, so normalizing here keeps `Admin` and `admin` from
  // becoming two different accounts.
  const username = input.admin.username.trim().toLowerCase();
  const email = input.admin.email.trim().toLowerCase();
  const timestamp = now();

  const user = await db.systemUser.create({
    data: {
      id: newId(),
      systemCode: newSystemCode('USR'),
      fName: input.admin.fName.trim(),
      username,
      email,
      passwordHash: input.admin.passwordHash,
      roleId: superAdminRoleId,
      status: 'ACTIVE',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  });

  await upsertAppSetting(db, APP_NAME_KEY, 'STRING', input.appName.trim(), 'Name of the application');

  // Only written when a logo was actually uploaded. The old seed hardcoded a
  // path into the gitignored uploads dir, so every fresh clone or volume
  // started with a broken image.
  if (input.logoPath) {
    await upsertAppSetting(db, APP_LOGO_PATH_KEY, 'STRING', input.logoPath, 'Path to the application logo');
  }

  // Audit record only -- never read for gating (see the header note).
  await upsertAppSetting(
    db,
    SETUP_COMPLETED_AT_KEY,
    'STRING',
    String(timestamp),
    'UNIX timestamp of first-run setup',
  );

  return {
    userId: user.id,
    username: user.username,
    email: user.email,
    roleKey: SYSTEM_SUPER_ADMIN_ROLE_KEY,
    permissionCount: allPermissionIds.length,
    tenantRoleCreated,
  };
}

async function upsertAppSetting(
  db: PrismaLike,
  key: string,
  dataType: 'STRING',
  value: string,
  description: string,
): Promise<void> {
  const timestamp = now();
  await db.appSetting.upsert({
    where: { key },
    update: { value, updatedAt: timestamp },
    create: {
      id: newId(),
      key,
      dataType,
      value,
      description,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  });
}
