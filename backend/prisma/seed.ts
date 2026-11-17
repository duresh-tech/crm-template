/**
 * Development seed: initializes a fresh instance non-interactively.
 *
 *   npm run seed                 (ts-node, host development)
 *   node dist/prisma/seed.js     (inside the built container image)
 *
 * This is a thin wrapper over the SAME shared bootstrap the setup wizard uses
 * (src/common/bootstrap/bootstrap.ts), so a seeded instance and a
 * wizard-initialized one are byte-for-byte equivalent. It creates exactly one
 * role -- SYSTEM_SUPER_ADMIN, holding every permission.
 *
 * Idempotent: a no-op once any system user exists.
 *
 * In production, prefer the setup wizard at /setup. It asks for real
 * credentials instead of using the well-known defaults below. Override these
 * with SEED_ADMIN_USERNAME / SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD /
 * SEED_ADMIN_NAME / SEED_APP_NAME / SEED_TENANT_ROLE.
 */
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import {
  bootstrapInstance,
  cleanupRemovedPermissions,
  isInitialized,
} from '../src/common/bootstrap/bootstrap';

const prisma = new PrismaClient();

async function main() {
  if (await isInitialized(prisma)) {
    // Still worth running: this prunes permissions for modules that were
    // removed since the instance was first created.
    const removed = await cleanupRemovedPermissions(prisma);
    console.log(
      `Instance already initialized - nothing to seed.${
        removed > 0 ? ` Removed ${removed} legacy permission(s).` : ''
      }`,
    );
    console.log('To start over: drop the database volume, then re-run.');
    return;
  }

  const password = process.env.SEED_ADMIN_PASSWORD ?? 'Admin@12345';
  // Hashed before opening the transaction - argon2id is slow enough to risk
  // the transaction timeout on a cpu-limited container.
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

  console.log('Bootstrapping a fresh instance...');
  const result = await prisma.$transaction(
    (tx) =>
      bootstrapInstance(tx, {
        admin: {
          fName: process.env.SEED_ADMIN_NAME ?? 'System Administrator',
          username: process.env.SEED_ADMIN_USERNAME ?? 'admin',
          email: process.env.SEED_ADMIN_EMAIL ?? 'admin@system.local',
          passwordHash,
        },
        appName: process.env.SEED_APP_NAME ?? 'CRM Template',
        logoPath: null,
        createTenantRole: process.env.SEED_TENANT_ROLE !== 'false',
      }),
    { timeout: 20_000 },
  );

  console.log(`  + ${result.permissionCount} permissions`);
  console.log(`  + role ${result.roleKey} (all permissions)`);
  if (result.tenantRoleCreated) console.log('  + role TENANT_ADMIN (tenant portal)');
  console.log(`  + user ${result.username} (password: ${password})`);
  console.log('Seed complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
