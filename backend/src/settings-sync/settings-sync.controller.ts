import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SettingsSyncService } from './settings-sync.service';
import { SyncLogListQueryDto, SyncSettingsDto } from './dto/sync-settings.dto';

@ApiTags('System / Settings Sync')
@ApiBearerAuth()
@Controller('system/settings-sync')
export class SettingsSyncController {
  constructor(private readonly settingsSync: SettingsSyncService) {}

  @Post()
  @RequirePermissions('settings-sync:run')
  @ApiOperation({
    summary: 'Backfill businesses with setting definitions they lack',
    description:
      'Insert-only, matched by settingKey. An existing value is never ' +
      'overwritten and an existing row is never re-worded, so a business keeps ' +
      'the terms it was set up with. dryRun reports what would be inserted ' +
      'and writes no setting rows.',
  })
  @ApiOkResponse({
    schema: {
      example: { dryRun: false, businessesProcessed: 3, inserted: 7, skipped: 65, failed: 0 },
    },
  })
  run(@Body() dto: SyncSettingsDto, @CurrentUser('id') actorId: string) {
    return this.settingsSync.sync(dto, actorId);
  }

  @Get('logs')
  @RequirePermissions('settings-sync:logs')
  @ApiOperation({
    summary: 'What past sync runs did',
    description:
      'Insertions and failures. Definitions a business already held are ' +
      'counted in the run response rather than logged per row - otherwise ' +
      'every run writes definitions x businesses entries and buries the ones ' +
      'worth reading.',
  })
  findLogs(@Query() query: SyncLogListQueryDto) {
    return this.settingsSync.findLogs(query);
  }
}
