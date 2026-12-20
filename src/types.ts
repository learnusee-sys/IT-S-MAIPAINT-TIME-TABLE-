export type DayIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sun ... 6 = Sat

export type AlarmSound = 'chime' | 'bell' | 'pulse' | 'morning';

export type ReminderOffset = 0 | 5 | 10 | 15 | 30;

export type TabId = 'today' | 'week' | 'alarms';

export interface ScheduleItem {
  id: string;
  title: string;
  startTime: string; // HH:mm 24-hour format
  endTime: string; // HH:mm or ''
  days: DayIndex[]; // empty treated as everyday in safety checks
  alarmEnabled: boolean;
  remindBefore: ReminderOffset; // minutes before startTime for heads-up notification
  sound: AlarmSound;
  notes: string;
  createdAt: number;
}

export interface AppSettings {
  use24Hour: boolean;
  defaultSound: AlarmSound;
  vibrationEnabled: boolean;
  notificationsEnabled: boolean;
}

export interface ActiveAlarm {
  item: ScheduleItem;
  kind: 'alarm' | 'reminder';
  triggeredAt: number;
  label: string;
}

export interface SnoozedAlarm {
  itemId: string;
  wakeAt: number; // timestamp ms
}

export const DAY_META: { index: DayIndex; short: string; letter: string; full: string }[] = [
  { index: 0, short: 'Sun', letter: 'S', full: 'Sunday' },
  { index: 1, short: 'Mon', letter: 'M', full: 'Monday' },
  { index: 2, short: 'Tue', letter: 'T', full: 'Tuesday' },
  { index: 3, short: 'Wed', letter: 'W', full: 'Wednesday' },
  { index: 4, short: 'Thu', letter: 'T', full: 'Thursday' },
  { index: 5, short: 'Fri', letter: 'F', full: 'Friday' },
  { index: 6, short: 'Sat', letter: 'S', full: 'Saturday' },
];

export const ALL_DAYS: DayIndex[] = [0, 1, 2, 3, 4, 5, 6];

export const ALARM_SOUNDS: { id: AlarmSound; label: string }[] = [
  { id: 'chime', label: 'Gentle Chime' },
  { id: 'bell', label: 'Classic Bell' },
  { id: 'pulse', label: 'Bright Pulse' },
  { id: 'morning', label: 'Soft Morning' },
];

export const REMINDER_OPTIONS: { value: ReminderOffset; label: string }[] = [
  { value: 0, label: 'At time only' },
  { value: 5, label: '5 min before' },
  { value: 10, label: '10 min before' },
  { value: 15, label: '15 min before' },
  { value: 30, label: '30 min before' },
];
