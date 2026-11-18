import { Module } from '@nestjs/common';
import { TenantBusinessSettingsController } from './tenant-business-settings.controller';
import { TenantBusinessSettingsSelfController } from './tenant-business-settings-self.controller';
import { TenantBusinessSettingsService } from './tenant-business-settings.service';

@Module({
  controllers: [TenantBusinessSettingsController, TenantBusinessSettingsSelfController],
  providers: [TenantBusinessSettingsService],
  exports: [TenantBusinessSettingsService],
})
export class TenantBusinessSettingsModule {}
