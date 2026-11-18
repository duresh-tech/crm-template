import { Injectable, Logger } from '@nestjs/common';
import type { Prisma, SettingDefinition } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { listResponse, paginate } from '../common/dto/query.dto';
import { newId, now } from '../common/utils/id.util';
import { settingRowFromDefinition } from '../tenant-business-settings/setting-row.util';
import { SyncLogListQueryDto, SyncSettingsDto } from './dto/sync-settings.dto';

export interface SyncResult {
  dryRun: boolean;
  businessesProcessed: number;
  inserted: number;
  skipped: number;
  failed: number;
}

@Injectable()
export class SettingsSyncService {
  private readonly logger = new Logger(SettingsSyncService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Backfill businesses with the ACTIVE definitions they have no row for.
   *
   * Insert-only, matched by settingKey. It never overwrites a value, and
   * never refreshes a label, rule or flag on a row that already exists - that
   * is the whole point of the per-business copy: a business keeps the terms it
   * was set up with even after the catalogue is re-worded.
   *
   * dryRun reports what would be inserted and writes no setting rows.
   */
  async sync(dto: SyncSettingsDto, actorId?: string): Promise<SyncResult> {
    const definitions = await this.prisma.settingDefinition.findMany({
      where: { status: 'ACTIVE' },
    });
    return this.run(definitions, dto, actorId);
  }

  /**
   * The same backfill, narrowed to one definition.
   *
   * This is what `autoSyncToExistingTenants` fires. The reference runs a full
   * cross-tenant sync of every definition instead, inline in the create
   * request - so adding one setting re-walks the entire catalogue for every
   * business, and the log cannot say which definition caused the run.
   */
  async syncDefinition(settingDefinitionId: string, actorId?: string): Promise<SyncResult> {
    const definition = await this.prisma.settingDefinition.findFirst({
      where: { id: settingDefinitionId, status: 'ACTIVE' },
    });
    if (!definition) {
      return { dryRun: false, businessesProcessed: 0, inserted: 0, skipped: 0, failed: 0 };
    }
    return this.run([definition], { mode: 'ALL', dryRun: false } as SyncSettingsDto, actorId);
  }

  private async run(
    definitions: SettingDefinition[],
    dto: SyncSettingsDto,
    actorId?: string,
  ): Promise<SyncResult> {
    const businessIds = await this.resolveTargets(dto);
    const result: SyncResult = {
      dryRun: dto.dryRun,
      businessesProcessed: businessIds.length,
      inserted: 0,
      skipped: 0,
      failed: 0,
    };
    if (definitions.length === 0 || businessIds.length === 0) return result;

    for (const tenantBusinessId of businessIds) {
      const existing = await this.prisma.tenantBusinessSetting.findMany({
        where: { tenantBusinessId, status: { not: 'DELETED' } },
        select: { settingKey: true },
      });
      const held = new Set(existing.map((row) => row.settingKey));
      const missing = definitions.filter((def) => !held.has(def.settingKey));

      result.skipped += definitions.length - missing.length;
      if (missing.length === 0) continue;

      const timestamp = now();
      const logs: Prisma.TenantBusinessSettingSyncLogCreateManyInput[] = [];

      if (dto.dryRun) {
        // `inserted` reads as "would be inserted" here; the dryRun flag comes
        // back in the same response so a caller can say which it means.
        result.inserted += missing.length;
        for (const def of missing) {
          logs.push(this.logRow(tenantBusinessId, def.id, 'SKIPPED', 'Dry run - not inserted', actorId, timestamp));
        }
      } else {
        try {
          await this.prisma.tenantBusinessSetting.createMany({
            data: missing.map((def, index) =>
              settingRowFromDefinition(def, tenantBusinessId, timestamp, index, actorId),
            ),
          });
          result.inserted += missing.length;
          for (const def of missing) {
            logs.push(this.logRow(tenantBusinessId, def.id, 'INSERTED', null, actorId, timestamp));
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Unknown error';
          this.logger.error(`Settings sync failed for business ${tenantBusinessId}: ${message}`);
          result.failed += missing.length;
          for (const def of missing) {
            logs.push(
              this.logRow(tenantBusinessId, def.id, 'FAILED', message.slice(0, 490), actorId, timestamp),
            );
          }
        }
      }

      /**
       * Note what is NOT logged: a SKIPPED row per definition the business
       * already had. The reference writes those, so every run costs
       * definitions x businesses rows and the entries that matter - what was
       * actually inserted, and what failed - are buried in them. The count is
       * in the response instead.
       */
      if (logs.length) {
        await this.prisma.tenantBusinessSettingSyncLog.createMany({ data: logs });
      }
    }

    return result;
  }

  private logRow(
    tenantBusinessId: string,
    settingDefinitionId: string,
    action: 'INSERTED' | 'SKIPPED' | 'FAILED',
    remarks: string | null,
    syncedBy: string | undefined,
    syncedAt: number,
  ): Prisma.TenantBusinessSettingSyncLogCreateManyInput {
    return {
      id: newId(),
      tenantBusinessId,
      settingDefinitionId,
      action,
      remarks,
      syncedBy,
      syncedAt,
    };
  }

  private async resolveTargets(dto: SyncSettingsDto): Promise<string[]> {
    if (dto.mode === 'SELECTED') {
      // Checked against real businesses rather than trusted: an id that does
      // not exist would otherwise surface as a foreign-key error recorded as
      // FAILED, which reads like the sync broke rather than like a bad input.
      const businesses = await this.prisma.tenantBusiness.findMany({
        where: { id: { in: dto.tenantBusinessIds ?? [] }, status: { not: 'DELETED' } },
        select: { id: true },
      });
      return businesses.map((business) => business.id);
    }

    const businesses = await this.prisma.tenantBusiness.findMany({
      where: { status: { not: 'DELETED' } },
      select: { id: true },
    });
    return businesses.map((business) => business.id);
  }

  async findLogs(query: SyncLogListQueryDto) {
    const { page, limit, tenantBusinessId, settingDefinitionId, action, sortOrder } = query;

    const where = {
      ...(tenantBusinessId ? { tenantBusinessId } : {}),
      ...(settingDefinitionId ? { settingDefinitionId } : {}),
      ...(action ? { action } : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.tenantBusinessSettingSyncLog.findMany({
        where,
        orderBy: { syncedAt: sortOrder },
        include: {
          tenantBusiness: { select: { id: true, name: true } },
          settingDefinition: { select: { id: true, settingKey: true, settingLabel: true } },
        },
        ...paginate(page, limit),
      }),
      this.prisma.tenantBusinessSettingSyncLog.count({ where }),
    ]);

    return listResponse(items, total, page, limit);
  }
}
