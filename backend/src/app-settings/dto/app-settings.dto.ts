import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { checkValueType } from '../../common/utils/setting-value.util';

export const AppSettingDataTypeEnum = z.enum([
  'STRING',
  'TEXT',
  'INTEGER',
  'DECIMAL',
  'BOOLEAN',
  'JSON',
  'DATE',
  'DATETIME',
  'TIME',
  'FILE',
]);
const AppSettingStatusEnum = z.enum(['ACTIVE', 'INACTIVE', 'BLOCKED', 'DELETED']);

/** Shared by the create DTO's refinement and the service's update path (which
 * must validate against the row's existing, immutable dataType).
 *
 * The per-type checks live in `common/utils/setting-value.util.ts`, which the
 * tenant business settings store uses too - nine of these ten types are the
 * same check, and two copies of them would drift. `TEXT` is this store's own
 * and maps onto STRING, which is unchecked anyway. */
export function validateValueForDataType(
  dataType: z.infer<typeof AppSettingDataTypeEnum>,
  value: string,
): string | null {
  return checkValueType(dataType === 'TEXT' ? 'STRING' : dataType, value);
}

const CreateAppSettingSchema = z
  .object({
    key: z.string().min(1).max(150),
    dataType: AppSettingDataTypeEnum,
    value: z.string().min(1),
    description: z.string().max(255).optional(),
  })
  .superRefine((data, ctx) => {
    const error = validateValueForDataType(data.dataType, data.value);
    if (error) ctx.addIssue({ code: z.ZodIssueCode.custom, message: error, path: ['value'] });
  });

const UpdateAppSettingSchema = z.object({
  value: z.string().min(1).optional(),
  description: z.string().max(255).optional(),
  status: AppSettingStatusEnum.exclude(['DELETED']).optional(),
});

export class CreateAppSettingDto extends createZodDto(CreateAppSettingSchema) {}
export class UpdateAppSettingDto extends createZodDto(UpdateAppSettingSchema) {}
