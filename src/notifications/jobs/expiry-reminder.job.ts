import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import {
  addDays,
  DEFAULT_TIME_ZONE,
  startOfDayInTimeZone,
  todayInTimeZone,
} from '../../common/utils/date.util';
import { PrismaService } from '../../database/prisma.service';
import { DEFAULT_EXPIRING_DAYS } from '../../fridge/fridge.service';
import {
  ExpiringLotForDigest,
  NotificationsService,
} from '../notifications.service';

export const EXPIRY_REMINDER_JOB_NAME = 'fridge-expiry-reminder';
export const PENDING_DELIVERY_JOB_NAME = 'pending-notifications-delivery';

const DEFAULT_EXPIRY_CRON = '0 8 * * *';
const DEFAULT_PENDING_CRON = '*/1 * * * *';
const DEFAULT_MAX_OVERDUE_DAYS = 7;

@Injectable()
export class ExpiryReminderJob implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ExpiryReminderJob.name);
  private expirySweepRunning = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly configService: ConfigService,
    private readonly schedulerRegistry: SchedulerRegistry,
  ) {}

  onModuleInit(): void {
    const enabled = this.configService.get<string>('ENABLE_CRON_JOBS');
    if (enabled === 'false' || process.env.NODE_ENV === 'test') {
      this.logger.log('Tắt cron job thông báo theo cấu hình môi trường');
      return;
    }

    const timeZone =
      this.configService.get<string>('APP_TIME_ZONE')?.trim() ||
      DEFAULT_TIME_ZONE;
    const expiryCron =
      this.configService.get<string>('EXPIRY_REMINDER_CRON')?.trim() ||
      DEFAULT_EXPIRY_CRON;
    const pendingCron =
      this.configService.get<string>('PENDING_NOTIFICATION_CRON')?.trim() ||
      DEFAULT_PENDING_CRON;

    this.registerCron(EXPIRY_REMINDER_JOB_NAME, expiryCron, timeZone, () =>
      this.runExpiryReminderSweep(),
    );
    this.registerCron(PENDING_DELIVERY_JOB_NAME, pendingCron, timeZone, () =>
      this.runPendingDeliverySweep(),
    );
  }

  onModuleDestroy(): void {
    for (const name of [EXPIRY_REMINDER_JOB_NAME, PENDING_DELIVERY_JOB_NAME]) {
      if (this.schedulerRegistry.doesExist('cron', name)) {
        const job = this.schedulerRegistry.getCronJob(name);
        void job.stop();
        this.schedulerRegistry.deleteCronJob(name);
      }
    }
  }

  /**
   * Quét các lô thực phẩm còn hàng sắp hết hạn (trong N ngày tới) hoặc vừa quá hạn
   * (trong vòng maxOverdueDays ngày gần nhất), gom theo nhóm và gửi digest qua FCM.
   */
  async runExpiryReminderSweep(now: Date = new Date()) {
    if (this.expirySweepRunning) {
      return {
        skipped: true,
        groupsChecked: 0,
        sentCount: 0,
        skippedCount: 0,
        failedCount: 0,
      };
    }

    this.expirySweepRunning = true;
    try {
      const timeZone =
        this.configService.get<string>('APP_TIME_ZONE')?.trim() ||
        DEFAULT_TIME_ZONE;
      const reminderDays = this.parsePositiveInt(
        this.configService.get<string>('EXPIRY_REMINDER_DAYS'),
        DEFAULT_EXPIRING_DAYS,
      );
      const maxOverdueDays = this.parsePositiveInt(
        this.configService.get<string>('EXPIRY_MAX_OVERDUE_DAYS'),
        DEFAULT_MAX_OVERDUE_DAYS,
      );

      const today = todayInTimeZone(timeZone, now);
      const startOfDayUtc = startOfDayInTimeZone(timeZone, now);
      const lowerBound = addDays(today, -maxOverdueDays);
      const upperBound = addDays(today, reminderDays);

      const items = await this.prisma.fridgeItem.findMany({
        where: {
          quantity: { gt: 0 },
          expiryDate: {
            not: null,
            gte: lowerBound,
            lte: upperBound,
          },
        },
        select: {
          id: true,
          groupId: true,
          expiryDate: true,
          group: { select: { name: true } },
          food: { select: { name: true } },
        },
        orderBy: [{ expiryDate: 'asc' }, { addedAt: 'asc' }],
      });

      const byGroup = new Map<
        string,
        { groupName: string; items: ExpiringLotForDigest[] }
      >();

      for (const item of items) {
        if (!item.expiryDate) continue;
        let bucket = byGroup.get(item.groupId);
        if (!bucket) {
          bucket = { groupName: item.group.name, items: [] };
          byGroup.set(item.groupId, bucket);
        }
        bucket.items.push({
          id: item.id,
          expiryDate: item.expiryDate,
          foodName: item.food.name,
        });
      }

      let sentCount = 0;
      let skippedCount = 0;
      let failedCount = 0;

      for (const [groupId, bucket] of byGroup.entries()) {
        const result = await this.notifications.sendExpiryDigestForGroup({
          groupId,
          groupName: bucket.groupName,
          items: bucket.items,
          today,
          startOfDayUtc,
        });
        sentCount += result.sentCount;
        skippedCount += result.skippedCount;
        failedCount += result.failedCount;
      }

      this.logger.log(
        `Quét nhắc hạn hoàn tất: ${byGroup.size} nhóm, gửi ${sentCount}, bỏ qua trùng ${skippedCount}, lỗi ${failedCount}`,
      );

      return {
        skipped: false,
        groupsChecked: byGroup.size,
        sentCount,
        skippedCount,
        failedCount,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Lỗi khi chạy tác vụ nhắc hạn: ${message}`);
      throw error;
    } finally {
      this.expirySweepRunning = false;
    }
  }

  async runPendingDeliverySweep() {
    try {
      const result = await this.notifications.deliverPendingLogs();
      if (result.processed > 0) {
        this.logger.log(
          `Gửi thông báo chờ: xử lý ${result.processed}, thành công ${result.sent}, lỗi ${result.failed}`,
        );
      }
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Lỗi khi gửi thông báo chờ: ${message}`);
      throw error;
    }
  }

  private registerCron(
    name: string,
    expression: string,
    timeZone: string,
    task: () => Promise<unknown>,
  ): void {
    const job = CronJob.from({
      cronTime: expression,
      onTick: () => {
        void task().catch(() => undefined);
      },
      timeZone,
      start: false,
    });
    this.schedulerRegistry.addCronJob(name, job);
    job.start();
    this.logger.log(
      `Đã đăng ký cron "${name}" (${expression}, múi giờ ${timeZone})`,
    );
  }

  private parsePositiveInt(raw: string | undefined, fallback: number): number {
    if (raw === undefined || raw.trim() === '') return fallback;
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 0) return fallback;
    return parsed;
  }
}
