import { Controller, Get, Header, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { formatYmd, UserAutopayStatus } from '@autopayradar/shared';
import { JwtAuthGuard } from '../common/auth.guard';
import { StoreService } from '../common/store.service';

@ApiTags('M10 Dashboard & Calendar')
@Controller('v1')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class DashboardController {
  constructor(private readonly store: StoreService) {}

  @Get('dashboard/summary')
  summary(
    @Req() req: { user: { userId: string } },
    @Query('days') daysParam?: string,
  ) {
    const days = Number(daysParam || 30);
    const now = Date.now();
    const horizon = now + days * 86_400_000;

    const items = Array.from(this.store.autopayItems.values()).filter(
      (i) => i.userId === req.user.userId && i.userStatus !== UserAutopayStatus.REJECTED,
    );
    const upcoming = items.filter(
      (i) => i.nextDebitDate.getTime() >= now - 86_400_000 && i.nextDebitDate.getTime() <= horizon,
    );
    const monthlyOutflowMin = items
      .filter((i) => i.userStatus !== UserAutopayStatus.PAUSED)
      .reduce((sum, i) => sum + i.amountMin, 0);
    const monthlyOutflowMax = items
      .filter((i) => i.userStatus !== UserAutopayStatus.PAUSED)
      .reduce((sum, i) => sum + i.amountMax, 0);

    return {
      horizonDays: days,
      totalAutopays: items.length,
      upcomingCount: upcoming.length,
      monthlyOutflowMin,
      monthlyOutflowMax,
      upcoming: upcoming.sort((a, b) => a.nextDebitDate.getTime() - b.nextDebitDate.getTime()),
    };
  }

  @Get('calendar/ics')
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="autopayradar.ics"')
  exportIcs(@Req() req: { user: { userId: string } }) {
    const items = Array.from(this.store.autopayItems.values()).filter(
      (i) => i.userId === req.user.userId && i.userStatus !== UserAutopayStatus.REJECTED,
    );
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//AutoPayRadar//Autopay Reminders//EN',
      'CALSCALE:GREGORIAN',
    ];
    for (const item of items) {
      const ymd = formatYmd(item.nextDebitDate).replace(/-/g, '');
      const amt = item.isVariable
        ? `Estimated INR ${item.amountMin}-${item.amountMax}`
        : `INR ${item.amountMin}`;
      lines.push(
        'BEGIN:VEVENT',
        `UID:${item.id}@autopayradar.in`,
        `DTSTART;VALUE=DATE:${ymd}`,
        `SUMMARY:AutoPayRadar: ${item.merchantName} (${amt})`,
        `DESCRIPTION:Trust Level: ${item.trustLevel} - ${item.trustWhy}`,
        'END:VEVENT',
      );
    }
    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }
}
