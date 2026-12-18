import { Global, Module } from '@nestjs/common';
import { StoreService } from './common/store.service';
import { AuthModule } from './m1-auth/auth.module';
import { AccountsModule } from './m2-accounts/accounts.module';
import { AuthenticityModule } from './m3-authenticity/authenticity.module';
import { IngestionModule } from './m4-ingestion/ingestion.module';
import { AutopayModule } from './m5-autopay/autopay.module';
import { RemindersModule } from './m6-reminders/reminders.module';
import { NotificationsModule } from './m7-notifications/notifications.module';
import { DashboardController } from './m10-dashboard/dashboard.controller';
import { RiskController } from './m11-risk/risk.controller';
import { PrivacyController } from './m12-privacy/privacy.controller';
import { AdminController } from './m13-admin/admin.controller';
import { HealthController } from './m16-observability/health.controller';
import { DemoSeedService } from './seed-demo';

@Global()
@Module({
  providers: [StoreService],
  exports: [StoreService],
})
class StoreModule {}

@Module({
  imports: [
    StoreModule,
    AuthModule,
    AuthenticityModule,
    AccountsModule,
    AutopayModule,
    IngestionModule,
    NotificationsModule,
    RemindersModule,
  ],
  controllers: [
    DashboardController,
    RiskController,
    PrivacyController,
    AdminController,
    HealthController,
  ],
  providers: [DemoSeedService],
})
export class AppModule {}
