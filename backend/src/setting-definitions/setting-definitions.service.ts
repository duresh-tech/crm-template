import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { listResponse, paginate } from '../common/dto/query.dto';
import { newId, newSystemCode, now } from '../common/utils/id.util';
import {
  validateSettingValue,
  type SettingValueTypeName,
} from '../common/utils/setting-value.util';
import { SettingsSyncService } from '../settings-sync/settings-sync.service';
import {
  CreateSettingDefinitionDto,
  SettingDefinitionListQueryDto,
  UpdateSettingDefinitionDto,
} from './dto/setting-definition.dto';

/**
 * The system-authored catalogue of settings every tenant business carries.
 *
 * Writing here never reaches an existing business's value. A definition is a
 * template for copies; the copies are `tenant_business_settings` rows and they
 * are deliberately independent once made - see the schema docblock.
 */
@Injectable()
export class SettingDefinitionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settingsSync: SettingsSyncService,
  ) {}

  async findAll(query: SettingDefinitionListQueryDto) {
    const { page, limit, search, status, category, sortBy, sortOrder } = query;

    const where = {
      ...(status ? { status } : {}),
      // Postgres compares text case-sensitively, so every contains filter
      // needs this. `as const` is required - mode widens to string in a
      // standalone where object and Prisma's types reject it.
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
      this.prisma.settingDefinition.findMany({
        where,
        orderBy: { [sortBy]: sortOrder },
        ...paginate(page, limit),
      }),
      this.prisma.settingDefinition.count({ where }),
    ]);

    return listResponse(items, total, page, limit);
  }

  async findOne(id: string) {
    const definition = await this.prisma.settingDefinition.findUnique({ where: { id } });
    if (!definition) throw new NotFoundException('Setting definition not found');
    return definition;
  }

  async create(dto: CreateSettingDefinitionDto, actorId?: string) {
    const existing = await this.prisma.settingDefinition.findUnique({
      where: { settingKey: dto.settingKey },
    });
    if (existing) throw new ConflictException('settingKey already exists');

    const timestamp = now();
    const definition = await this.prisma.settingDefinition.create({
      data: {
        id: newId(),
        systemCode: newSystemCode('SDF'),
        ...dto,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    });

    if (definition.autoSyncToExistingTenants) {
      await this.settingsSync.syncDefinition(definition.id, actorId);
    }

    return definition;
  }

  async update(id: string, dto: UpdateSettingDefinitionDto, actorId?: string) {
    const definition = await this.findOne(id);

    if (dto.defaultValue !== undefined && dto.defaultValue !== '') {
      const error = validateSettingValue(
        definition.valueType as SettingValueTypeName,
        dto.defaultValue,
        dto.validationRules ?? definition.validationRules,
      );
      if (error) throw new BadRequestException(`defaultValue ${error}`);
    }

    /**
     * Turning encryption on would leave every already-copied value as
     * plaintext in a column the read path now hands to decryptValue, which
     * throws - so the setting stops loading for every business that has one,
     * and the only clue is a decryption error. Refuse rather than silently
     * break, and say what to do instead.
     */
    if (dto.isEncrypted === true && !definition.isEncrypted) {
      const copies = await this.prisma.tenantBusinessSetting.count({
        where: { settingDefinitionId: id },
      });
      if (copies > 0) {
        throw new BadRequestException(
          'Cannot turn on encryption for a definition businesses already hold: ' +
            `${copies} existing value(s) are stored as plain text and would fail to decrypt. ` +
            'Retire this definition (status INACTIVE) and create an encrypted one.',
        );
      }
    }

    /**
     * Built field by field rather than spread from the DTO.
     *
     * `settingKey` and `valueType` are immutable because every business holds
     * a copy stamped with both - change the type and existing values are
     * validated as one thing and rendered as another. The update schema is
     * `.strict()`, so an HTTP caller is already refused; this is what makes it
     * true for an internal caller as well, and the guarantee is load-bearing
     * enough not to live in one layer only.
     */
    const updated = await this.prisma.settingDefinition.update({
      where: { id },
      data: {
        category: dto.category,
        subCategory: dto.subCategory,
        settingLabel: dto.settingLabel,
        description: dto.description,
        defaultValue: dto.defaultValue,
        validationRules: dto.validationRules,
        isRequired: dto.isRequired,
        isEncrypted: dto.isEncrypted,
        isReadonly: dto.isReadonly,
        isVisible: dto.isVisible,
        autoSyncToExistingTenants: dto.autoSyncToExistingTenants,
        sortOrder: dto.sortOrder,
        status: dto.status,
        updatedAt: now(),
      },
    });

    // Only on the false -> true edge: a definition already set to auto-sync
    // has been synced, and re-running on every unrelated edit would mean a
    // cross-tenant write every time someone fixes a typo in a label.
    if (!definition.autoSyncToExistingTenants && updated.autoSyncToExistingTenants) {
      await this.settingsSync.syncDefinition(updated.id, actorId);
    }

    return updated;
  }

  /** Distinct categories, for the console's filter. */
  async categories() {
    const rows = await this.prisma.settingDefinition.findMany({
      distinct: ['category'],
      select: { category: true },
      orderBy: { category: 'asc' },
    });
    return { items: rows.map((row) => row.category) };
  }
}
