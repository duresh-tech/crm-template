import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma, TenantBusinessSetting } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { listResponse, paginate } from '../common/dto/query.dto';
import { now } from '../common/utils/id.util';
import { decryptValue, encryptValue } from '../common/utils/encryption.util';
import {
  validateSettingValue,
  type SettingValueTypeName,
} from '../common/utils/setting-value.util';
import { settingRowFromDefinition } from './setting-row.util';
import {
  BatchUpdateTenantBusinessSettingDto,
  TenantBusinessSettingListQueryDto,
  UpdateTenantBusinessSettingDto,
} from './dto/tenant-business-setting.dto';

/**
 * Blanks encrypted values on the way out.
 *
 * The ciphertext never leaves the server, and a blank on the way back in
 * means "unchanged" rather than "clear it" - see update().
 */
function mask<T extends { isEncrypted: boolean; settingValue: string | null }>(row: T): T {
  if (!row.isEncrypted || row.settingValue === null) return row;
  return { ...row, settingValue: '' };
}

@Injectable()
export class TenantBusinessSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  // ---------------------------------------------------------------- copy-down

  /**
   * Give a new business its own copy of every ACTIVE setting definition.
   *
   * Takes the caller's transaction client and must run inside the transaction
   * that creates the business, so a failure here rolls the business back too.
   * A business with no settings rows renders an empty settings screen and
   * breaks any code that reads a setting by key - and nothing would say why.
   */
  async copyDefaultsForBusiness(
    tx: Prisma.TransactionClient,
    tenantBusinessId: string,
    actorId?: string,
  ): Promise<void> {
    const definitions = await tx.settingDefinition.findMany({ where: { status: 'ACTIVE' } });
    if (definitions.length === 0) return;

    const timestamp = now();
    await tx.tenantBusinessSetting.createMany({
      data: definitions.map((definition, index) =>
        settingRowFromDefinition(definition, tenantBusinessId, timestamp, index, actorId),
      ),
    });
  }

  // ------------------------------------------------------- system (any business)

  async findAll(query: TenantBusinessSettingListQueryDto) {
    const { page, limit, tenantBusinessId, search, category, status } = query;

    const where = {
      tenantBusinessId,
      status: status ?? { not: 'DELETED' as const },
      ...(category ? { category: { equals: category, mode: 'insensitive' as const } } : {}),
      ...(search
        ? {
            OR: [
              { settingKey: { contains: search, mode: 'insensitive' as const } },
              { settingLabel: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.tenantBusinessSetting.findMany({
        where,
        orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }, { settingLabel: 'asc' }],
        ...paginate(page, limit),
      }),
      this.prisma.tenantBusinessSetting.count({ where }),
    ]);

    return listResponse(items.map(mask), total, page, limit);
  }

  async findOne(id: string) {
    const row = await this.prisma.tenantBusinessSetting.findFirst({
      where: { id, status: { not: 'DELETED' } },
    });
    if (!row) throw new NotFoundException('Setting not found');
    return mask(row);
  }

  /**
   * A system administrator may write a value that is locked to the tenant -
   * `isReadonly` governs the tenant portal, and this is the surface that sets
   * it. The lock is per business, so one business can be granted an exception
   * without touching the catalogue.
   */
  async update(id: string, dto: UpdateTenantBusinessSettingDto, actorId?: string) {
    const row = await this.prisma.tenantBusinessSetting.findFirst({
      where: { id, status: { not: 'DELETED' } },
    });
    if (!row) throw new NotFoundException('Setting not found');

    const data: Prisma.TenantBusinessSettingUpdateInput = {
      updatedAt: now(),
      updatedBy: actorId,
    };

    if (dto.settingValue !== undefined && !(row.isEncrypted && dto.settingValue === '')) {
      data.settingValue = this.prepareValue(row, dto.settingValue);
    }
    if (dto.isReadonly !== undefined) data.isReadonly = dto.isReadonly;
    if (dto.status !== undefined) data.status = dto.status;

    const updated = await this.prisma.tenantBusinessSetting.update({ where: { id }, data });
    return mask(updated);
  }

  // ------------------------------------------------------------ tenant self-service

  async findAllForBusiness(tenantBusinessId: string, category?: string) {
    const rows = await this.prisma.tenantBusinessSetting.findMany({
      where: {
        tenantBusinessId,
        status: 'ACTIVE',
        ...(category ? { category: { equals: category, mode: 'insensitive' as const } } : {}),
      },
      // Deliberately NOT filtered on isVisible. A hidden setting is still read
      // by application code, so the API returns it and carries the flag; the
      // settings screen is what leaves it out.
      orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }, { settingLabel: 'asc' }],
    });
    return rows.map(mask);
  }

  /**
   * Save several of a business's settings at once.
   *
   * One transaction: a batch that fails partway would leave the screen the
   * user is looking at half-saved, with no indication of which half.
   */
  async batchUpdateForBusiness(
    tenantBusinessId: string,
    dto: BatchUpdateTenantBusinessSettingDto,
    actorId?: string,
  ) {
    const keys = dto.updates.map((update) => update.settingKey.toLowerCase());
    if (new Set(keys).size !== keys.length) {
      throw new BadRequestException('updates must not name the same settingKey twice');
    }

    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.tenantBusinessSetting.findMany({
        where: { tenantBusinessId, settingKey: { in: keys }, status: 'ACTIVE' },
      });
      const byKey = new Map(rows.map((row) => [row.settingKey.toLowerCase(), row]));

      const results: TenantBusinessSetting[] = [];
      const timestamp = now();

      for (const update of dto.updates) {
        const key = update.settingKey.toLowerCase();
        const row = byKey.get(key);
        if (!row) throw new NotFoundException(`Setting "${update.settingKey}" not found`);

        // Thrown inside the transaction, so one locked row rolls the whole
        // batch back rather than saving everything around it.
        if (row.isReadonly) {
          throw new ForbiddenException(`Setting "${row.settingKey}" is locked for this business`);
        }

        if (row.isEncrypted && update.settingValue === '') {
          results.push(mask(row));
          continue;
        }

        const updated = await tx.tenantBusinessSetting.update({
          where: { id: row.id },
          data: {
            settingValue: this.prepareValue(row, update.settingValue),
            updatedAt: timestamp,
            updatedBy: actorId,
          },
        });
        results.push(mask(updated));
      }

      return results;
    });
  }

  // -------------------------------------------------------------- server-side read

  /**
   * Every setting of a business as a plain map, decrypted.
   *
   * Deliberately unmasked: the caller is the server itself. Never return this
   * from a controller.
   */
  async getSettingsMapForBusiness(
    tenantBusinessId: string,
    keys?: string[],
  ): Promise<Record<string, string | null>> {
    const rows = await this.prisma.tenantBusinessSetting.findMany({
      where: {
        tenantBusinessId,
        status: 'ACTIVE',
        ...(keys?.length ? { settingKey: { in: keys.map((key) => key.toLowerCase()) } } : {}),
      },
      select: { settingKey: true, settingValue: true, isEncrypted: true },
    });

    const map: Record<string, string | null> = {};
    for (const row of rows) {
      map[row.settingKey] =
        row.isEncrypted && row.settingValue ? decryptValue(row.settingValue) : row.settingValue;
    }
    return map;
  }

  // --------------------------------------------------------------------- internals

  /**
   * Validate an incoming value against the row's own copied type and rules,
   * then encrypt it if the row says so.
   *
   * Every write path goes through here, which is what keeps the FILE path
   * check from being forgotten on one of them - the implementation this was
   * ported from guards its single-row update and not its batch update, so the
   * path tenants actually save files through was the unguarded one.
   */
  private prepareValue(row: TenantBusinessSetting, value: string): string {
    const error = validateSettingValue(
      row.valueType as SettingValueTypeName,
      value,
      row.validationRules,
      { currentValue: row.isEncrypted ? null : row.settingValue },
    );
    if (error) throw new BadRequestException(`settingValue ${error}`);
    return row.isEncrypted && value !== '' ? encryptValue(value) : value;
  }
}
