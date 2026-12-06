const VN_TZ = "Asia/Ho_Chi_Minh";

/**
 * Returns YYYY-MM-DD in Asia/Ho_Chi_Minh (UTC+7), optionally shifted by `dayResetHour` (0..6).
 * For example, with `dayResetHour = 3`, times from 00:00 to 02:59:59 still belong to the previous logical day.
 */
export function getTodayDateStr(
  now: Date = new Date(),
  dayResetHour = 0
): string {
  const calendarDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: VN_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  const safeReset =
    Number.isFinite(dayResetHour) && dayResetHour > 0
      ? Math.min(6, Math.floor(dayResetHour))
      : 0;
  if (safeReset > 0) {
    const { hour } = getVnTimeParts(now);
    if (hour < safeReset) {
      return addDays(calendarDate, -1);
    }
  }

  return calendarDate;
}

/**
 * Returns current time parts in Asia/Ho_Chi_Minh.
 */
export function getVnTimeParts(now: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: VN_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? "0");

  const rawHour = get("hour");
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: get("minute"),
    second: get("second"),
  };
}

export function addDays(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = utc.getUTCFullYear();
  const mm = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(utc.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/**
 * Returns Monday..Sunday (7 YYYY-MM-DD strings) for the week containing dateStr.
 */
export function getWeekRange(dateStr: string): string[] {
  const [y, m, d] = dateStr.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  const dayOfWeek = utc.getUTCDay(); // 0=Sun..6=Sat
  const offsetFromMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const mondayStr = addDays(dateStr, offsetFromMonday);
  return Array.from({ length: 7 }, (_, i) => addDays(mondayStr, i));
}

export function getMonthRange(
  year: number,
  month: number
): { from: string; to: string } {
  const mm = String(month).padStart(2, "0");
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    from: `${year}-${mm}-01`,
    to: `${year}-${mm}-${String(lastDay).padStart(2, "0")}`,
  };
}

export interface CalendarCell {
  dateStr: string;
  day: number;
  inCurrentMonth: boolean;
}

/**
 * Returns 42 cells (6 rows x 7 cols, Mon..Sun) for rendering a month grid.
 */
export function getMonthCalendarGrid(
  year: number,
  month: number
): CalendarCell[] {
  const firstDayUtc = new Date(Date.UTC(year, month - 1, 1));
  const startDow = firstDayUtc.getUTCDay(); // 0=Sun..6=Sat
  const offsetFromMonday = (startDow + 6) % 7; // 0=Mon..6=Sun
  const firstMonthStr = `${year}-${String(month).padStart(2, "0")}-01`;
  const gridStartStr = addDays(firstMonthStr, -offsetFromMonday);

  return Array.from({ length: 42 }, (_, idx) => {
    const dateStr = addDays(gridStartStr, idx);
    const [cy, cm, cd] = dateStr.split("-").map(Number);
    return {
      dateStr,
      day: cd,
      inCurrentMonth: cy === year && cm === month,
    };
  });
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function getYearProgress(now: Date = new Date()): number {
  const { year, month, day, hour, minute } = getVnTimeParts(now);
  const start = Date.UTC(year, 0, 1, 0, 0, 0);
  const current = Date.UTC(year, month - 1, day, hour, minute, 0);
  const totalDays = isLeapYear(year) ? 366 : 365;
  const pct = ((current - start) / (totalDays * 86400000)) * 100;
  return Math.min(100, Math.max(0, Number(pct.toFixed(1))));
}

export function getDayProgress(now: Date = new Date()): number {
  const { hour, minute } = getVnTimeParts(now);
  return Math.min(100, Math.max(0, Math.round(((hour * 60 + minute) / 1440) * 100)));
}

export function getIsoWeekNumber(now: Date = new Date()): number {
  const { year, month, day } = getVnTimeParts(now);
  const target = new Date(Date.UTC(year, month - 1, day));
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  return Math.ceil(((target.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

const WEEKDAY_VI = [
  "Chủ Nhật",
  "Thứ Hai",
  "Thứ Ba",
  "Thứ Tư",
  "Thứ Năm",
  "Thứ Sáu",
  "Thứ Bảy",
];

const WEEKDAY_EN = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const MONTH_EN_FULL = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function formatVietnameseDate(now: Date = new Date()): string {
  const { year, month, day } = getVnTimeParts(now);
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const dd = String(day).padStart(2, "0");
  const mm = String(month).padStart(2, "0");
  return `${WEEKDAY_VI[dow]}, ${dd} Tháng ${mm}, ${year}`;
}

export function formatDisplayDate(
  now: Date = new Date(),
  locale: "en" | "vi" = "en"
): string {
  if (locale === "vi") return formatVietnameseDate(now);
  const { year, month, day } = getVnTimeParts(now);
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const dd = String(day).padStart(2, "0");
  return `${WEEKDAY_EN[dow]}, ${MONTH_EN_FULL[month - 1]} ${dd}, ${year}`;
}

export function getGreetingByHour(
  hour: number,
  locale: "en" | "vi" = "vi"
): {
  text: string;
  icon: "sunrise" | "sun" | "sunset" | "moon";
} {
  if (locale === "en") {
    if (hour >= 5 && hour < 12) return { text: "Good morning", icon: "sunrise" };
    if (hour >= 12 && hour < 14) return { text: "Good afternoon", icon: "sun" };
    if (hour >= 14 && hour < 18) return { text: "Good afternoon", icon: "sunset" };
    return { text: "Good evening", icon: "moon" };
  }
  if (hour >= 5 && hour < 12) return { text: "Chào buổi sáng", icon: "sunrise" };
  if (hour >= 12 && hour < 14) return { text: "Chào buổi trưa", icon: "sun" };
  if (hour >= 14 && hour < 18) return { text: "Chào buổi chiều", icon: "sunset" };
  return { text: "Chào buổi tối", icon: "moon" };
}
