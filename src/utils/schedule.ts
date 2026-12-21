import {
  ALL_DAYS,
  DAY_META,
  type AzanReciter,
  type DayIndex,
  type PrayerTimeItem,
  type ScheduleItem,
  type TimeConflict,
} from '../types';

export function getDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function timeToMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function minutesToHHMM(totalMinutes: number): string {
  const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatTime(timeStr: string, use24Hour: boolean): string {
  if (!timeStr) return '';
  const [hRaw, mRaw] = timeStr.split(':').map(Number);
  if (Number.isNaN(hRaw) || Number.isNaN(mRaw)) return timeStr;
  if (use24Hour) {
    return `${String(hRaw).padStart(2, '0')}:${String(mRaw).padStart(2, '0')}`;
  }
  const period = hRaw >= 12 ? 'PM' : 'AM';
  const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
  return `${h12}:${String(mRaw).padStart(2, '0')} ${period}`;
}

export function formatClock(date: Date, use24Hour: boolean): { time: string; period: string; seconds: string } {
  const hRaw = date.getHours();
  const m = String(date.getMinutes()).padStart(2, '0');
  const s = String(date.getSeconds()).padStart(2, '0');
  if (use24Hour) {
    return { time: `${String(hRaw).padStart(2, '0')}:${m}`, period: '', seconds: s };
  }
  const period = hRaw >= 12 ? 'PM' : 'AM';
  const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
  return { time: `${h12}:${m}`, period, seconds: s };
}

export function formatDuration(startTime: string, endTime: string): string {
  if (!endTime) return '';
  const start = timeToMinutes(startTime);
  const end = timeToMinutes(endTime);
  const diff = end >= start ? end - start : 1440 - start + end;
  if (diff <= 0) return '';
  const hrs = Math.floor(diff / 60);
  const mins = diff % 60;
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs} hr`;
  return `${mins} min`;
}

export function formatDaysSummary(days: DayIndex[]): string {
  const unique = Array.from(new Set(days)).sort((a, b) => a - b);
  if (unique.length === 7 || unique.length === 0) return 'Every day';
  if (unique.length === 5 && [1, 2, 3, 4, 5].every((d) => unique.includes(d as DayIndex))) {
    return 'Weekdays';
  }
  if (unique.length === 2 && unique.includes(0) && unique.includes(6)) {
    return 'Weekends';
  }
  return unique.map((d) => DAY_META[d].short).join(', ');
}

export function itemsForDay(items: ScheduleItem[], day: DayIndex): ScheduleItem[] {
  return items
    .filter((item) => item.days.length === 0 || item.days.includes(day))
    .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
}

export function getNextUpcomingItem(
  items: ScheduleItem[],
  now: Date,
  completedToday: Set<string>,
): { item: ScheduleItem; minutesUntil: number; dayOffset: number } | null {
  const nowDay = now.getDay() as DayIndex;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  let best: { item: ScheduleItem; minutesUntil: number; dayOffset: number } | null = null;

  for (let offset = 0; offset < 7; offset++) {
    const day = ((nowDay + offset) % 7) as DayIndex;
    const dayItems = itemsForDay(items, day);
    for (const item of dayItems) {
      if (offset === 0 && completedToday.has(item.id)) continue;
      const itemMin = timeToMinutes(item.startTime);
      const diff = offset * 1440 + (itemMin - nowMinutes);
      if (diff >= 0 && (!best || diff < best.minutesUntil)) {
        best = { item, minutesUntil: diff, dayOffset: offset };
      }
    }
    if (best) break;
  }

  return best;
}

export function getNextPrayer(
  prayers: PrayerTimeItem[],
  now: Date,
  prayedToday: Set<string>,
): { prayer: PrayerTimeItem; minutesUntil: number } | null {
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const sorted = [...prayers].sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));
  if (sorted.length === 0) return null;

  for (const prayer of sorted) {
    if (prayedToday.has(prayer.id)) continue;
    const diff = timeToMinutes(prayer.time) - nowMinutes;
    if (diff >= 0) {
      return { prayer, minutesUntil: diff };
    }
  }
  const first = sorted[0];
  return {
    prayer: first,
    minutesUntil: 1440 - nowMinutes + timeToMinutes(first.time),
  };
}

export function formatCountdown(minutesUntil: number): string {
  if (minutesUntil <= 0) return 'Starting now';
  if (minutesUntil < 60) return `In ${minutesUntil} min`;
  const hrs = Math.floor(minutesUntil / 60);
  const mins = minutesUntil % 60;
  if (hrs >= 24) {
    const days = Math.floor(hrs / 24);
    return days === 1 ? 'Tomorrow' : `In ${days} days`;
  }
  return mins > 0 ? `In ${hrs}h ${mins}m` : `In ${hrs} hr`;
}

export function formatMmSs(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function createSampleSchedule(): ScheduleItem[] {
  const now = Date.now();
  return [
    {
      id: 'sample-morning',
      title: 'Wake up & morning routine',
      startTime: '06:00',
      endTime: '06:45',
      days: [...ALL_DAYS],
      alarmEnabled: true,
      remindBefore: 0,
      sound: 'siren',
      notes: 'Wash up, drink water, and prepare for the day.',
      createdAt: now - 5000,
    },
    {
      id: 'sample-breakfast',
      title: 'Breakfast & plan the day',
      startTime: '07:30',
      endTime: '08:15',
      days: [...ALL_DAYS],
      alarmEnabled: true,
      remindBefore: 5,
      sound: 'radar',
      notes: 'Review today’s timetable tasks.',
      createdAt: now - 4000,
    },
    {
      id: 'sample-focus',
      title: 'Main work / painting session',
      startTime: '09:00',
      endTime: '13:00',
      days: [1, 2, 3, 4, 5, 6],
      alarmEnabled: true,
      remindBefore: 10,
      sound: 'bell',
      notes: 'Focused deep work block.',
      createdAt: now - 3000,
    },
    {
      id: 'sample-lunch',
      title: 'Lunch & rest break',
      startTime: '13:30',
      endTime: '14:30',
      days: [...ALL_DAYS],
      alarmEnabled: true,
      remindBefore: 5,
      sound: 'pulse',
      notes: 'Step away and recharge.',
      createdAt: now - 2000,
    },
    {
      id: 'sample-evening',
      title: 'Evening wrap-up & tomorrow prep',
      startTime: '20:30',
      endTime: '21:15',
      days: [...ALL_DAYS],
      alarmEnabled: true,
      remindBefore: 10,
      sound: 'radar',
      notes: 'Check off completed tasks and set alarms.',
      createdAt: now - 1000,
    },
  ];
}

export function createSampleExamSchedule(): ScheduleItem[] {
  const now = Date.now();
  return [
    {
      id: 'exam-morning-rev',
      title: 'Morning quick revision',
      startTime: '05:45',
      endTime: '07:15',
      days: [...ALL_DAYS],
      alarmEnabled: true,
      remindBefore: 5,
      sound: 'siren',
      notes: 'Review key formulas, summaries, and weak topics.',
      createdAt: now - 3000,
    },
    {
      id: 'exam-paper',
      title: 'Exam hall / paper time',
      startTime: '09:00',
      endTime: '11:30',
      days: [1, 2, 3, 4, 5],
      alarmEnabled: true,
      remindBefore: 30,
      sound: 'bell',
      notes: 'Bring ID card, pens, and calculator.',
      createdAt: now - 2000,
    },
    {
      id: 'exam-past-q',
      title: 'Past questions practice',
      startTime: '16:30',
      endTime: '18:00',
      days: [...ALL_DAYS],
      alarmEnabled: true,
      remindBefore: 10,
      sound: 'radar',
      notes: 'Practice tomorrow’s exam paper under timed conditions.',
      createdAt: now - 1000,
    },
  ];
}

export function createDefaultPrayerTimes(defaultReciter: AzanReciter = 'alafasy'): PrayerTimeItem[] {
  return [
    {
      id: 'fajr',
      name: 'Fajr',
      arabicName: 'الفجر',
      time: '05:25',
      enabled: true,
      remindBefore: 0,
      reciter: defaultReciter,
      notes: 'Dawn prayer',
    },
    {
      id: 'dhuhr',
      name: 'Dhuhr',
      arabicName: 'الظهر',
      time: '12:45',
      enabled: true,
      remindBefore: 0,
      reciter: defaultReciter,
      notes: 'Jumu’ah on Fridays',
    },
    {
      id: 'asr',
      name: 'Asr',
      arabicName: 'العصر',
      time: '15:55',
      enabled: true,
      remindBefore: 0,
      reciter: defaultReciter,
      notes: 'Afternoon prayer',
    },
    {
      id: 'maghrib',
      name: 'Maghrib',
      arabicName: 'المغرب',
      time: '18:20',
      enabled: true,
      remindBefore: 0,
      reciter: defaultReciter,
      notes: 'Sunset prayer',
    },
    {
      id: 'isha',
      name: 'Isha',
      arabicName: 'العشاء',
      time: '19:35',
      enabled: true,
      remindBefore: 0,
      reciter: defaultReciter,
      notes: 'Night prayer',
    },
  ];
}

export function generateId(prefix = 'task'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function getDurationMinutes(startTime: string, endTime: string): number {
  if (!startTime || !endTime) return 0;
  const start = timeToMinutes(startTime);
  const end = timeToMinutes(endTime);
  const diff = end >= start ? end - start : 1440 - start + end;
  return diff > 0 && diff < 1440 ? diff : 0;
}

/**
 * Returns one or two minute-intervals representing [startTime, endTime) on a single 24h day.
 * If endTime is empty, returns a 1-minute point interval at startTime.
 */
function toIntervals(startTime: string, endTime: string): Array<[number, number]> {
  const start = timeToMinutes(startTime);
  if (!endTime) return [[start, start + 1]];
  const end = timeToMinutes(endTime);
  if (end === start) return [[start, start + 1]];
  if (end > start) return [[start, end]];
  // Overnight wrap (e.g. 23:00 to 01:00)
  return [
    [start, 1440],
    [0, end],
  ];
}

function intervalsOverlap(a: [number, number], b: [number, number]): boolean {
  return a[0] < b[1] && b[0] < a[1];
}

function effectiveDays(days: DayIndex[]): DayIndex[] {
  return days.length === 0 ? [...ALL_DAYS] : days;
}

export function findScheduleConflicts(
  candidate: { startTime: string; endTime: string; days: DayIndex[] },
  existingItems: ScheduleItem[],
  prayers: PrayerTimeItem[] = [],
  excludeId?: string,
): TimeConflict[] {
  if (!candidate.startTime) return [];
  const candDays = new Set(effectiveDays(candidate.days));
  const candIntervals = toIntervals(candidate.startTime, candidate.endTime);
  const conflicts: TimeConflict[] = [];

  for (const item of existingItems) {
    if (excludeId && item.id === excludeId) continue;
    if (!item.startTime) continue;

    const itemDays = effectiveDays(item.days);
    const sharedDays = itemDays
      .filter((d) => candDays.has(d))
      .sort((a, b) => a - b);
    if (sharedDays.length === 0) continue;

    if (item.startTime === candidate.startTime) {
      conflicts.push({
        kind: 'exact',
        targetId: item.id,
        targetTitle: item.title,
        targetStartTime: item.startTime,
        targetEndTime: item.endTime,
        sharedDays,
      });
      continue;
    }

    const itemIntervals = toIntervals(item.startTime, item.endTime);
    const overlaps = candIntervals.some((ci) =>
      itemIntervals.some((ii) => intervalsOverlap(ci, ii)),
    );
    if (overlaps) {
      conflicts.push({
        kind: 'overlap',
        targetId: item.id,
        targetTitle: item.title,
        targetStartTime: item.startTime,
        targetEndTime: item.endTime,
        sharedDays,
      });
    }
  }

  // Also detect clashes with enabled Prayer times
  for (const prayer of prayers) {
    if (!prayer.enabled || !prayer.time) continue;
    const pMin = timeToMinutes(prayer.time);
    const pInterval: [number, number] = [pMin, pMin + 1];
    const hitsPrayer = candIntervals.some((ci) => intervalsOverlap(ci, pInterval));
    if (hitsPrayer) {
      conflicts.push({
        kind: 'prayer',
        targetId: prayer.id,
        targetTitle: `${prayer.name} prayer`,
        targetStartTime: prayer.time,
        targetEndTime: '',
        sharedDays: [],
      });
    }
  }

  return conflicts;
}

export function getDayConflictMap(
  items: ScheduleItem[],
  prayers: PrayerTimeItem[],
  day: DayIndex,
): { map: Record<string, TimeConflict[]>; taskClashCount: number } {
  const dayItems = itemsForDay(items, day);
  const map: Record<string, TimeConflict[]> = {};
  const clashingIds = new Set<string>();

  for (const item of dayItems) {
    const conflicts = findScheduleConflicts(
      { startTime: item.startTime, endTime: item.endTime, days: [day] },
      dayItems,
      prayers,
      item.id,
    );
    if (conflicts.length > 0) {
      map[item.id] = conflicts;
      if (conflicts.some((c) => c.kind === 'exact' || c.kind === 'overlap')) {
        clashingIds.add(item.id);
      }
    }
  }

  return { map, taskClashCount: clashingIds.size };
}

export function findNextFreeTime(
  preferredStart: string,
  durationMinutes: number,
  days: DayIndex[],
  existingItems: ScheduleItem[],
  prayers: PrayerTimeItem[] = [],
  excludeId?: string,
): { startTime: string; endTime: string } | null {
  const dur = durationMinutes > 0 && durationMinutes <= 360 ? durationMinutes : 0;
  const startBase = timeToMinutes(preferredStart || '08:00');
  // Search in 15-minute steps over the next 24 hours
  for (let step = 1; step <= 96; step++) {
    const candMin = (Math.ceil(startBase / 15) * 15 + step * 15) % 1440;
    const candStart = minutesToHHMM(candMin);
    const candEnd = dur > 0 ? minutesToHHMM(candMin + dur) : '';
    const hits = findScheduleConflicts(
      { startTime: candStart, endTime: candEnd, days },
      existingItems,
      prayers,
      excludeId,
    );
    if (hits.length === 0) {
      return { startTime: candStart, endTime: candEnd };
    }
  }
  return null;
}

export function getExamDaysRemaining(startDate: string, now: Date): number | null {
  if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return null;
  const [y, m, d] = startDate.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
}
