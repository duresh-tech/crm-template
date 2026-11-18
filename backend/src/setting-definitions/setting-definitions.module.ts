import { Module } from '@nestjs/common';
import { SettingDefinitionsController } from './setting-definitions.controller';
import { SettingDefinitionsService } from './setting-definitions.service';
import { SettingsSyncModule } from '../settings-sync/settings-sync.module';

@Module({
  imports: [SettingsSyncModule],
  controllers: [SettingDefinitionsController],
  providers: [SettingDefinitionsService],
  exports: [SettingDefinitionsService],
})
export class SettingDefinitionsModule {}
