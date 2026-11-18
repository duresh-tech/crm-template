import { Module } from '@nestjs/common';
import { SettingsSyncController } from './settings-sync.controller';
import { SettingsSyncService } from './settings-sync.service';

@Module({
  controllers: [SettingsSyncController],
  providers: [SettingsSyncService],
  exports: [SettingsSyncService],
})
export class SettingsSyncModule {}
