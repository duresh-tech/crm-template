import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import {
  validateSettingValue,
  type SettingValueTypeName,
} from '../../common/utils/setting-value.util';

export const SettingValueTypeEnum = z.enum([
  'STRING',
  'INTEGER',
  'DECIMAL',
  'BOOLEAN',
  'JSON',
  'ARRAY',
  'OBJECT',
  'DATE',
  'DATETIME',
  'TIME',
  'COLOR',
  'FILE',
  'URL',
  'EMAIL',
  'PHONE',
]);

export const SettingDefinitionStatusEnum = z.enum(['ACTIVE', 'INACTIVE']);

/** The fields a definition shares between create and update. */
const DefinitionFields = {
  category: z.string().trim().min(1).max(50),
  subCategory: z.string().trim().max(50).optional(),
  settingLabel: z.string().trim().min(1).max(150),
  description: z.string().trim().max(500).optional(),
  defaultValue: z.string().max(100000).optional(),
  validationRules: z
    .string()
    .max(2000)
    .optional()
    .refine(
      (value) => {
        if (value === undefined || value === '') return true;
        try {
          const parsed: unknown = JSON.parse(value);
          return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed);
        } catch {
          return false;
        }
      },
      { message: 'validationRules must be a JSON object' },
    ),
  isRequired: z.coerce.boolean().default(false),
  isEncrypted: z.coerce.boolean().default(false),
  isReadonly: z.coerce.boolean().default(false),
  isVisible: z.coerce.boolean().default(true),
  autoSyncToExistingTenants: z.coerce.boolean().default(false),
  sortOrder: z.coerce.number().int().default(0),
};

const CreateSettingDefinitionSchema = z
  .object({
    ...DefinitionFields,
    /**
     * Lowercased on write. Application code reads settings by this string, so
     * it is immutable afterwards - renaming one would silently detach every
     * business's copy from the catalogue.
     */
    settingKey: z
      .string()
      .trim()
      .min(1)
      .max(150)
      .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, 'settingKey may only contain letters, digits, . _ -')
      .transform((value) => value.toLowerCase()),
    valueType: SettingValueTypeEnum,
  })
  .superRefine((data, ctx) => {
    if (data.defaultValue === undefined || data.defaultValue === '') return;
    const error = validateSettingValue(
      data.valueType as SettingValueTypeName,
      data.defaultValue,
      data.validationRules,
    );
    if (error) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: error, path: ['defaultValue'] });
    }
  });

/**
 * `settingKey` and `valueType` are absent on purpose: both are immutable once
 * businesses hold copies stamped with them. Changing the type would leave
 * every existing value validated against one type and rendered as another.
 */
const UpdateSettingDefinitionSchema = z
  .object({
    category: DefinitionFields.category.optional(),
    subCategory: DefinitionFields.subCategory,
    settingLabel: DefinitionFields.settingLabel.optional(),
    description: DefinitionFields.description,
    defaultValue: DefinitionFields.defaultValue,
    validationRules: DefinitionFields.validationRules,
    isRequired: z.coerce.boolean().optional(),
    isEncrypted: z.coerce.boolean().optional(),
    isReadonly: z.coerce.boolean().optional(),
    isVisible: z.coerce.boolean().optional(),
    autoSyncToExistingTenants: z.coerce.boolean().optional(),
    sortOrder: z.coerce.number().int().optional(),
    status: SettingDefinitionStatusEnum.optional(),
  })
  .strict();

const SettingDefinitionListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(150).optional(),
  status: SettingDefinitionStatusEnum.optional(),
  category: z.string().trim().max(50).optional(),
  sortBy: z.enum(['settingKey', 'category', 'sortOrder', 'createdAt']).default('sortOrder'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});

export class CreateSettingDefinitionDto extends createZodDto(CreateSettingDefinitionSchema) {}
export class UpdateSettingDefinitionDto extends createZodDto(UpdateSettingDefinitionSchema) {}
export class SettingDefinitionListQueryDto extends createZodDto(
  SettingDefinitionListQuerySchema,
) {}
