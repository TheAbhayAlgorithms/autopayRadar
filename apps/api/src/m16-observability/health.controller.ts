import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { StoreService } from '../common/store.service';
import { ReminderEngineService } from '../m6-reminders/reminder.service';

@ApiTags('M16 Observability & Health')
@Controller('v1')
export class HealthController {
  constructor(
    private readonly store: StoreService,
    private readonly reminderService: ReminderEngineService,
  ) {}

  @Get('health')
  health() {
    const missedSlo = this.reminderService.findMissedSloInstances();
    const auditChain = this.store.verifyAuditChain();
    return {
      status: missedSlo.length === 0 && auditChain.intact ? 'healthy' : 'degraded',
      service: 'autopayradar-api',
      timestamp: new Date().toISOString(),
      slo: {
        missedRemindersOver5Min: missedSlo.length,
        targetSloPercent: 99.9,
      },
      auditChainIntact: auditChain.intact,
    };
  }
}
