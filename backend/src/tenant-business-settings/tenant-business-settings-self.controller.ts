import { Body, Controller, ForbiddenException, Get, Patch, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import { RequireTenantPermissions } from '../common/decorators/require-tenant-permissions.decorator';
import {
  CurrentTenantUser,
  type TenantAuthUser,
} from '../common/decorators/current-tenant-user.decorator';
import { TenantJwtAuthGuard } from '../common/guards/tenant-jwt-auth.guard';
import { TenantPermissionsGuard } from '../common/guards/tenant-permissions.guard';
import { PrismaService } from '../prisma/prisma.service';
import { TenantBusinessSettingsService } from './tenant-business-settings.service';
import {
  BatchUpdateTenantBusinessSettingDto,
  TenantSettingQueryDto,
} from './dto/tenant-business-setting.dto';

/**
 * A business's own settings.
 *
 * `@Public()` turns off the SYSTEM JWT guard so the tenant guard pair below
 * can take over - it does not make these routes unauthenticated, and it has
 * no effect on the API key requirement, which is a separate axis.
 */
@ApiTags('Tenant / Business Settings')
@ApiBearerAuth()
@Public()
@UseGuards(TenantJwtAuthGuard, TenantPermissionsGuard)
@Controller('tenant/business-settings')
export class TenantBusinessSettingsSelfController {
  constructor(
    private readonly settings: TenantBusinessSettingsService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * The business this call acts for.
   *
   * The same rule as the tenant API key routes, and applied to the WRITE path
   * as well as the read one. The implementation this was ported from lets the
   * GET name a business while its batch PATCH resolves one with findFirst, so
   * a user mapped to several reads one business's settings and saves them
   * onto whichever row the database happened to return.
   */
  private async resolveBusiness(tenantUserId: string, requested?: string): Promise<string> {
    const mappings = await this.prisma.tenantMappedBusiness.findMany({
      where: { tenantUserId, status: 'ACTIVE' },
      select: { tenantBusinessId: true },
    });
    const ids = mappings.map((mapping) => mapping.tenantBusinessId);

    if (ids.length === 0) throw new ForbiddenException('No business mapped to this account');
    if (requested) {
      if (!ids.includes(requested)) {
        throw new ForbiddenException('That business is not mapped to this account');
      }
      return requested;
    }
    if (ids.length > 1) {
      throw new ForbiddenException(
        'This account is mapped to several businesses - name one with tenantBusinessId',
      );
    }
    return ids[0];
  }

  @Get()
  @RequireTenantPermissions('tenant-business-settings:view')
  @ApiOperation({
    summary: "This business's settings",
    description:
      'A bare array, ordered by category then sortOrder. Hidden settings ' +
      '(isVisible false) ARE returned - application code still reads them; ' +
      'the settings screen is what leaves them out. Encrypted values come ' +
      'back blank.',
  })
  @ApiOkResponse({ schema: { example: [] } })
  async findAll(
    @CurrentTenantUser() user: TenantAuthUser,
    @Query() query: TenantSettingQueryDto,
  ) {
    const businessId = await this.resolveBusiness(user.id, query.tenantBusinessId);
    return this.settings.findAllForBusiness(businessId, query.category);
  }

  @Patch()
  @RequireTenantPermissions('tenant-business-settings:update')
  @ApiOperation({
    summary: 'Save several settings at once',
    description:
      'One transaction: if any named setting is locked for this business the ' +
      'whole batch is refused, so the screen is never half-saved. A blank ' +
      'value on an encrypted setting means unchanged, not cleared.',
  })
  async batchUpdate(
    @CurrentTenantUser() user: TenantAuthUser,
    @Body() dto: BatchUpdateTenantBusinessSettingDto,
  ) {
    const businessId = await this.resolveBusiness(user.id, dto.tenantBusinessId);
    return this.settings.batchUpdateForBusiness(businessId, dto, user.id);
  }
}
