import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

const TenantBusinessSettingStatusEnum = z.enum(['ACTIVE', 'INACTIVE', 'DELETED']);

const TenantBusinessSettingListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  /** Required: this list is always one business's settings. */
  tenantBusinessId: z.string().uuid(),
  search: z.string().trim().max(150).optional(),
  category: z.string().trim().max(50).optional(),
  status: TenantBusinessSettingStatusEnum.exclude(['DELETED']).optional(),
});

const UpdateTenantBusinessSettingSchema = z
  .object({
    /**
     * Blank on an encrypted setting means "unchanged", not "clear it" - an
     * encrypted value reads back masked as '', so treating a blank submit as
     * a new value would silently destroy a working credential.
     */
    settingValue: z.string().max(100000).optional(),
    isReadonly: z.coerce.boolean().optional(),
    status: TenantBusinessSettingStatusEnum.exclude(['DELETED']).optional(),
  })
  .strict();

const BatchUpdateTenantBusinessSettingSchema = z.object({
  /**
   * Named explicitly rather than resolved by "whichever mapping comes back
   * first". A user mapped to several businesses would otherwise read one
   * business's settings and save them onto another.
   */
  tenantBusinessId: z.string().uuid().optional(),
  updates: z
    .array(
      z.object({
        settingKey: z.string().trim().min(1).max(150),
        settingValue: z.string().max(100000),
      }),
    )
    .min(1)
    .max(100),
});

const TenantSettingQuerySchema = z.object({
  tenantBusinessId: z.string().uuid().optional(),
  category: z.string().trim().max(50).optional(),
});

export class TenantBusinessSettingListQueryDto extends createZodDto(
  TenantBusinessSettingListQuerySchema,
) {}
export class UpdateTenantBusinessSettingDto extends createZodDto(
  UpdateTenantBusinessSettingSchema,
) {}
export class BatchUpdateTenantBusinessSettingDto extends createZodDto(
  BatchUpdateTenantBusinessSettingSchema,
) {}
export class TenantSettingQueryDto extends createZodDto(TenantSettingQuerySchema) {}
