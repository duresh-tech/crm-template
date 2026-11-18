import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { TenantBusinessSettingsService } from './tenant-business-settings.service';
import {
  TenantBusinessSettingListQueryDto,
  UpdateTenantBusinessSettingDto,
} from './dto/tenant-business-setting.dto';

const SETTING_EXAMPLE = {
  id: '019f357b-e5b1-73aa-9062-adc0f927a584',
  systemCode: 'TBS-MBX2K1-4F7A-0',
  tenantBusinessId: '019f3579-1b22-7000-9f4a-6d2b7c8e1a33',
  settingDefinitionId: '019f357a-aa10-7111-8c2d-91f0d5e4b672',
  category: 'General',
  settingKey: 'general.currencycode',
  settingLabel: 'Currency',
  valueType: 'STRING',
  settingValue: 'INR',
  isEncrypted: false,
  isReadonly: false,
  isVisible: true,
  status: 'ACTIVE',
};

/**
 * Any business's settings, for system administrators.
 *
 * There is no create and no delete: rows arrive only by copy-down when a
 * business is created, or by a sync run. A setting that should not exist is
 * retired at the definition.
 */
@ApiTags('System / Tenant Business Settings')
@ApiBearerAuth()
@Controller('system/tenant-business-settings')
export class TenantBusinessSettingsController {
  constructor(private readonly settings: TenantBusinessSettingsService) {}

  @Get()
  @RequirePermissions('tenant-business-settings:list')
  @ApiOperation({
    summary: "List one business's settings",
    description:
      'tenantBusinessId is required - these rows are always read one business ' +
      'at a time. Encrypted values come back blank; the ciphertext never ' +
      'leaves the server.',
  })
  @ApiOkResponse({ schema: { example: { items: [SETTING_EXAMPLE], meta: {} } } })
  findAll(@Query() query: TenantBusinessSettingListQueryDto) {
    return this.settings.findAll(query);
  }

  @Get(':id')
  @RequirePermissions('tenant-business-settings:view')
  @ApiOperation({ summary: 'View one setting' })
  @ApiParam({ name: 'id', description: 'Setting id (UUIDv7)' })
  findOne(@Param('id') id: string) {
    return this.settings.findOne(id);
  }

  @Patch(':id')
  @RequirePermissions('tenant-business-settings:update')
  @ApiOperation({
    summary: 'Update one setting, or lock it to the tenant',
    description:
      'isReadonly governs the TENANT portal, so a system administrator may ' +
      'still write a locked value here. A blank settingValue on an encrypted ' +
      'setting means unchanged, not cleared.',
  })
  @ApiParam({ name: 'id', description: 'Setting id (UUIDv7)' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateTenantBusinessSettingDto,
    @CurrentUser('id') actorId: string,
  ) {
    return this.settings.update(id, dto, actorId);
  }
}
