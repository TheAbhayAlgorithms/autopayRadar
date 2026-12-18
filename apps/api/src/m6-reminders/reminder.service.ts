import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import * as crypto from 'crypto';
import {
  ChannelType,
  ReminderStatus,
  TrustLevel,
  UserAutopayStatus,
  computeFireAt,
  formatYmd,
  resolveHolidayAwareDebitDate,
} from '@autopayradar/shared';
import {
  AutopayItemRecord,
  ReminderInstanceRecord,
  ReminderRuleRecord,
  StoreService,
} from '../common/store.service';
import { NotificationService } from '../m7-notifications/notification.service';

@Injectable()
export class ReminderEngineService {
  constructor(
    private readonly store: StoreService,
    private readonly notificationService: NotificationService,
  ) {}

  configureRule(
    userId: string,
    input: {
      itemId?: string;
      leadDays?: number[];
      timeOfDay?: string;
      channels?: ChannelType[];
      quietStart?: string;
      quietEnd?: string;
      repeatPolicy?: 'ESCALATE_6H' | 'NONE';
    },
  ): ReminderRuleRecord {
    const existing = Array.from(this.store.reminderRules.values()).find(
      (r) => r.userId === userId && r.itemId === input.itemId,
    );
    const rule: ReminderRuleRecord = {
      id: existing?.id || `rr_${crypto.randomBytes(5).toString('hex')}`,
      userId,
      itemId: input.itemId,
      leadDays: input.leadDays?.length ? input.leadDays : existing?.leadDays ?? [1],
      timeOfDay: input.timeOfDay || existing?.timeOfDay || '10:00',
      channels: input.channels?.length
        ? input.channels
        : existing?.channels ?? [ChannelType.PUSH, ChannelType.SMS],
      quietStart: input.quietStart ?? existing?.quietStart ?? '22:00',
      quietEnd: input.quietEnd ?? existing?.quietEnd ?? '08:00',
      repeatPolicy: input.repeatPolicy ?? existing?.repeatPolicy ?? 'ESCALATE_6H',
    };
    this.store.reminderRules.set(rule.id, rule);
    return rule;
  }

  /**
   * Plans or atomically re-plans reminders for an AutopayItem.
   * - Never schedules for Suspicious, Paused, or Rejected items.
   * - Holiday-aware: reminds on nominal date if shifted forward by weekend/bank holiday.
   * - Idempotent: itemId:debitDateYmd:leadDays:channel never double-schedules or double-sends.
   */
  planRemindersForItem(item: AutopayItemRecord): ReminderInstanceRecord[] {
    if (
      item.trustLevel === TrustLevel.SUSPICIOUS ||
      item.userStatus === UserAutopayStatus.PAUSED ||
      item.userStatus === UserAutopayStatus.REJECTED
    ) {
      for (const inst of this.store.reminderInstances.values()) {
        if (inst.itemId === item.id && inst.status === ReminderStatus.SCHEDULED) {
          inst.status = ReminderStatus.CANCELLED;
        }
      }
      return [];
    }

    const user = this.store.users.get(item.userId);
    const timezone = user?.timezone || 'Asia/Kolkata';

    const itemRule = Array.from(this.store.reminderRules.values()).find(
      (r) => r.userId === item.userId && r.itemId === item.id,
    );
    const globalRule = Array.from(this.store.reminderRules.values()).find(
      (r) => r.userId === item.userId && !r.itemId,
    );
    const rule = itemRule ||
      globalRule || {
        leadDays: [1],
        timeOfDay: '10:00',
        channels: [ChannelType.PUSH],
        quietStart: '22:00',
        quietEnd: '08:00',
      };

    const { effectiveRemindDate } = resolveHolidayAwareDebitDate(item.nextDebitDate);
    const debitDateYmd = formatYmd(effectiveRemindDate);
    const primaryChannel = rule.channels[0] || ChannelType.PUSH;
    const effectiveTime = this.applyQuietHours(
      rule.timeOfDay,
      rule.quietStart,
      rule.quietEnd,
    );

    const desiredKeys = new Set(
      rule.leadDays.map((lead) => `${item.id}:${debitDateYmd}:${lead}:${primaryChannel}`),
    );

    // Cancel only obsolete SCHEDULED instances whose key is no longer desired
    for (const inst of this.store.reminderInstances.values()) {
      if (
        inst.itemId === item.id &&
        inst.status === ReminderStatus.SCHEDULED &&
        !desiredKeys.has(inst.idempotencyKey)
      ) {
        inst.status = ReminderStatus.CANCELLED;
      }
    }

    const created: ReminderInstanceRecord[] = [];
    for (const lead of rule.leadDays) {
      const idempotencyKey = `${item.id}:${debitDateYmd}:${lead}:${primaryChannel}`;
      if (this.store.idempotencyIndex.has(idempotencyKey)) {
        continue;
      }
      const fireAt = computeFireAt({
        debitDateYmd,
        leadDays: lead,
        timeOfDay: effectiveTime,
        timezone,
      });

      const instance: ReminderInstanceRecord = {
        id: `rem_${crypto.randomBytes(6).toString('hex')}`,
        userId: item.userId,
        itemId: item.id,
        debitDateYmd,
        leadDays: lead,
        channel: primaryChannel,
        fireAt,
        status: ReminderStatus.SCHEDULED,
        idempotencyKey,
        createdAt: new Date(),
      };

      this.store.idempotencyIndex.add(idempotencyKey);
      this.store.reminderInstances.set(instance.id, instance);
      created.push(instance);
    }

    return created;
  }

  async dispatchDueReminders(now = new Date()): Promise<{ sentCount: number; failedCount: number }> {
    let sentCount = 0;
    let failedCount = 0;

    for (const inst of this.store.reminderInstances.values()) {
      if (inst.status !== ReminderStatus.SCHEDULED) continue;
      if (inst.snoozedUntil && inst.snoozedUntil.getTime() > now.getTime()) continue;
      if (inst.fireAt.getTime() > now.getTime()) continue;

      const item = this.store.autopayItems.get(inst.itemId);
      if (!item || item.trustLevel === TrustLevel.SUSPICIOUS) {
        inst.status = ReminderStatus.CANCELLED;
        continue;
      }

      const rule = Array.from(this.store.reminderRules.values()).find(
        (r) => r.userId === inst.userId && (!r.itemId || r.itemId === inst.itemId),
      );
      const res = await this.notificationService.deliverReminder(inst, item, rule?.channels);
      if (res.delivered) {
        inst.status = ReminderStatus.SENT;
        sentCount += 1;
      } else {
        inst.status = ReminderStatus.MISSED;
        failedCount += 1;
      }
    }

    return { sentCount, failedCount };
  }

  /**
   * Escalates reminders sent >6h ago that are still unacknowledged when debit is within 24h.
   */
  async escalateUnacknowledged(now = new Date()): Promise<number> {
    let escalated = 0;
    for (const inst of this.store.reminderInstances.values()) {
      if (inst.status !== ReminderStatus.SENT) continue;
      const hoursSinceFire = (now.getTime() - inst.fireAt.getTime()) / 3_600_000;
      const item = this.store.autopayItems.get(inst.itemId);
      if (!item) continue;
      const hoursToDebit = (item.nextDebitDate.getTime() - now.getTime()) / 3_600_000;
      if (hoursSinceFire >= 6 && hoursToDebit <= 24 && hoursToDebit > 0) {
        const nextChannel =
          inst.channel === ChannelType.PUSH ? ChannelType.SMS : ChannelType.WHATSAPP;
        const escKey = `${item.id}:${inst.debitDateYmd}:esc:${nextChannel}`;
        if (!this.store.idempotencyIndex.has(escKey)) {
          this.store.idempotencyIndex.add(escKey);
          const escInst: ReminderInstanceRecord = {
            ...inst,
            id: `rem_${crypto.randomBytes(6).toString('hex')}`,
            channel: nextChannel,
            idempotencyKey: escKey,
            fireAt: now,
          };
          const res = await this.notificationService.deliverReminder(escInst, item);
          if (res.delivered) {
            escInst.status = ReminderStatus.SENT;
            this.store.reminderInstances.set(escInst.id, escInst);
            escalated += 1;
          }
        }
      }
    }
    return escalated;
  }

  /**
   * Missed-reminder SLO check: returns instances still 'scheduled' > 5 minutes past fireAt.
   */
  findMissedSloInstances(now = new Date(), sloMinutes = 5): ReminderInstanceRecord[] {
    const thresholdMs = sloMinutes * 60_000;
    return Array.from(this.store.reminderInstances.values()).filter(
      (i) =>
        i.status === ReminderStatus.SCHEDULED &&
        (!i.snoozedUntil || i.snoozedUntil.getTime() <= now.getTime()) &&
        now.getTime() - i.fireAt.getTime() > thresholdMs,
    );
  }

  listUpcoming(userId: string) {
    return Array.from(this.store.reminderInstances.values())
      .filter((r) => r.userId === userId && r.status !== ReminderStatus.CANCELLED)
      .sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime());
  }

  ackReminder(userId: string, reminderId: string) {
    const inst = this.store.reminderInstances.get(reminderId);
    if (!inst) throw new NotFoundException('Reminder not found');
    if (inst.userId !== userId) {
      throw new ForbiddenException('IDOR blocked: reminder does not belong to user');
    }
    inst.status = ReminderStatus.ACK;
    return inst;
  }

  snoozeReminder(userId: string, reminderId: string, snoozeMinutes = 120) {
    const inst = this.store.reminderInstances.get(reminderId);
    if (!inst) throw new NotFoundException('Reminder not found');
    if (inst.userId !== userId) {
      throw new ForbiddenException('IDOR blocked: reminder does not belong to user');
    }
    inst.snoozedUntil = new Date(Date.now() + snoozeMinutes * 60_000);
    inst.status = ReminderStatus.SCHEDULED;
    return inst;
  }

  private applyQuietHours(timeOfDay: string, quietStart?: string, quietEnd?: string): string {
    if (!quietStart || !quietEnd) return timeOfDay;
    const toMin = (hhmm: string) => {
      const [h, m] = hhmm.split(':').map(Number);
      return h * 60 + m;
    };
    const t = toMin(timeOfDay);
    const qs = toMin(quietStart);
    const qe = toMin(quietEnd);
    const inQuiet = qs > qe ? t >= qs || t < qe : t >= qs && t < qe;
    return inQuiet ? quietEnd : timeOfDay;
  }
}
