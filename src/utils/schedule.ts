import { ALL_DAYS, DAY_META, type DayIndex, type ScheduleItem } from '../types';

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
      sound: 'morning',
      notes: 'Prayer, wash up, and drink water.',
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
      sound: 'chime',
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
      sound: 'chime',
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
      sound: 'morning',
      notes: 'Check off completed tasks and set alarms.',
      createdAt: now - 1000,
    },
  ];
}

export function generateId(): string {
  return `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
