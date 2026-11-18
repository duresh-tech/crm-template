import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SettingDefinitionsService } from './setting-definitions.service';
import {
  CreateSettingDefinitionDto,
  SettingDefinitionListQueryDto,
  UpdateSettingDefinitionDto,
} from './dto/setting-definition.dto';

const DEFINITION_EXAMPLE = {
  id: '019f357b-e5b1-73aa-9062-adc0f927a584',
  systemCode: 'SDF-MBX2K1-4F7A',
  category: 'General',
  subCategory: null,
  settingKey: 'general.currencycode',
  settingLabel: 'Currency',
  description: 'The currency amounts are shown in.',
  valueType: 'STRING',
  defaultValue: 'INR',
  validationRules: '{"enum":["INR","USD","EUR","GBP","AED"]}',
  isRequired: true,
  isEncrypted: false,
  isReadonly: false,
  isVisible: true,
  autoSyncToExistingTenants: false,
  sortOrder: 30,
  status: 'ACTIVE',
};

@ApiTags('System / Setting Definitions')
@ApiBearerAuth()
@Controller('system/setting-definitions')
export class SettingDefinitionsController {
  constructor(private readonly definitions: SettingDefinitionsService) {}

  @Get()
  @RequirePermissions('setting-definitions:list')
  @ApiOperation({
    summary: 'List setting definitions',
    description:
      'The catalogue itself, not any business\'s values. Editing a row here ' +
      'does not reach businesses that already hold a copy - see POST ' +
      '/system/settings-sync.',
  })
  @ApiOkResponse({ schema: { example: { items: [DEFINITION_EXAMPLE], meta: {} } } })
  findAll(@Query() query: SettingDefinitionListQueryDto) {
    return this.definitions.findAll(query);
  }

  /**
   * Declared before `:id`, or the parameter route swallows it - the same
   * ordering hazard as the API key scope templates' permission catalogue.
   */
  @Get('categories')
  @RequirePermissions('setting-definitions:list')
  @ApiOperation({ summary: 'Distinct categories currently in use' })
  categories() {
    return this.definitions.categories();
  }

  @Get(':id')
  @RequirePermissions('setting-definitions:view')
  @ApiOperation({ summary: 'View a setting definition' })
  @ApiParam({ name: 'id', description: 'Setting definition id (UUIDv7)' })
  findOne(@Param('id') id: string) {
    return this.definitions.findOne(id);
  }

  @Post()
  @RequirePermissions('setting-definitions:create')
  @ApiOperation({
    summary: 'Create a setting definition',
    description:
      'New businesses receive a copy automatically. Existing ones do not, ' +
      'unless autoSyncToExistingTenants is set - which backfills exactly ' +
      'this definition, on creation.',
  })
  @ApiCreatedResponse({ schema: { example: DEFINITION_EXAMPLE } })
  create(@Body() dto: CreateSettingDefinitionDto, @CurrentUser('id') actorId: string) {
    return this.definitions.create(dto, actorId);
  }

  @Patch(':id')
  @RequirePermissions('setting-definitions:update')
  @ApiOperation({
    summary: 'Update a setting definition',
    description:
      'settingKey and valueType are immutable: businesses hold copies stamped ' +
      'with both. There is no delete - retire a definition with ' +
      'status=INACTIVE, which stops it being copied while leaving existing ' +
      'values alone.',
  })
  @ApiParam({ name: 'id', description: 'Setting definition id (UUIDv7)' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateSettingDefinitionDto,
    @CurrentUser('id') actorId: string,
  ) {
    return this.definitions.update(id, dto, actorId);
  }
}
