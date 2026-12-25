/**
 * Tiện ích ngày tháng cho các cột kiểu DATE (ví dụ fridge_items.expiry_date).
 *
 * Prisma ánh xạ cột DATE thành Date ở 00:00 UTC, vì vậy mọi "ngày" trong
 * module tủ lạnh/thông báo được biểu diễn bằng Date tại 00:00 UTC của ngày đó.
 */

export const DEFAULT_TIME_ZONE = 'Asia/Ho_Chi_Minh';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Chuyển chuỗi `YYYY-MM-DD` thành Date tại 00:00 UTC. */
export function parseDateOnly(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    throw new Error(`Invalid date-only value: ${value}`);
  }
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  if (
    date.getUTCFullYear() !== Number(y) ||
    date.getUTCMonth() !== Number(m) - 1 ||
    date.getUTCDate() !== Number(d)
  ) {
    throw new Error(`Invalid calendar date: ${value}`);
  }
  return date;
}

/** Ngày hiện tại theo múi giờ chỉ định, trả về Date tại 00:00 UTC của ngày đó. */
export function todayInTimeZone(
  timeZone = DEFAULT_TIME_ZONE,
  now: Date = new Date(),
): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value);
  return new Date(Date.UTC(get('year'), get('month') - 1, get('day')));
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

/** Số ngày từ `from` đến `to` (cả hai là Date 00:00 UTC). */
export function diffInDays(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / DAY_MS);
}

export function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Thời điểm 00:00:00 của ngày hiện tại theo múi giờ chỉ định, quy đổi ra Date UTC
 * để so sánh với các cột TIMESTAMPTZ (như notification_logs.created_at).
 */
export function startOfDayInTimeZone(
  timeZone = DEFAULT_TIME_ZONE,
  now: Date = new Date(),
): Date {
  const localMidnightAsUtc = todayInTimeZone(timeZone, now);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(localMidnightAsUtc);
  const get = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value);
  const renderedAtUtcMidnight = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  const offsetMs = renderedAtUtcMidnight - localMidnightAsUtc.getTime();
  return new Date(localMidnightAsUtc.getTime() - offsetMs);
}
