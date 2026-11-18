import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

const SyncSettingsSchema = z
  .object({
    /** ALL every non-deleted business, or just the ones named. */
    mode: z.enum(['ALL', 'SELECTED']),
    tenantBusinessIds: z.array(z.string().uuid()).max(500).optional(),
    /** Report what would be inserted without writing any setting rows. */
    dryRun: z.coerce.boolean().default(false),
  })
  .superRefine((data, ctx) => {
    if (data.mode === 'SELECTED' && !data.tenantBusinessIds?.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'tenantBusinessIds is required when mode is SELECTED',
        path: ['tenantBusinessIds'],
      });
    }
  });

const SyncLogListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  tenantBusinessId: z.string().uuid().optional(),
  settingDefinitionId: z.string().uuid().optional(),
  action: z.enum(['INSERTED', 'SKIPPED', 'FAILED']).optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export class SyncSettingsDto extends createZodDto(SyncSettingsSchema) {}
export class SyncLogListQueryDto extends createZodDto(SyncLogListQuerySchema) {}
