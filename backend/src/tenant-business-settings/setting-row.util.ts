import type { Prisma, SettingDefinition } from '@prisma/client';
import { newId, newSystemCode } from '../common/utils/id.util';

/**
 * Build the row a business holds for one definition.
 *
 * There are three places a business gains settings - creation, an explicit
 * sync, and the seed's backfill - and the reference this was ported from
 * writes this field list out longhand in all three. They had already drifted
 * once (one of them dropped `isVisible`, so a hidden setting came back visible
 * on backfilled businesses and hidden on new ones). One builder, three
 * callers.
 */
export function settingRowFromDefinition(
  definition: SettingDefinition,
  tenantBusinessId: string,
  timestamp: number,
  index: number,
  actorId?: string,
): Prisma.TenantBusinessSettingCreateManyInput {
  return {
    id: newId(),
    /**
     * newSystemCode() stamps the millisecond plus four random hex. A single
     * createMany shares one millisecond, so the index is what actually
     * guarantees these are distinct rather than merely probably distinct.
     */
    systemCode: `${newSystemCode('TBS')}-${index}`,
    tenantBusinessId,
    settingDefinitionId: definition.id,
    category: definition.category,
    subCategory: definition.subCategory,
    settingKey: definition.settingKey,
    settingLabel: definition.settingLabel,
    description: definition.description,
    valueType: definition.valueType,
    settingValue: definition.defaultValue,
    validationRules: definition.validationRules,
    isEncrypted: definition.isEncrypted,
    isReadonly: definition.isReadonly,
    isVisible: definition.isVisible,
    sortOrder: definition.sortOrder,
    createdBy: actorId,
    updatedBy: actorId,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}
