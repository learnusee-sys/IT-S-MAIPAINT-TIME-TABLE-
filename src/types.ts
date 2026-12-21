export type DayIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sun ... 6 = Sat

export type AlarmSound = 'radar' | 'siren' | 'bell' | 'pulse';

export type AzanReciter = 'alafasy' | 'makkah' | 'qatami';

export type SoundId = AlarmSound | AzanReciter;

export type ScheduleMode = 'daily' | 'exam';

export type ReminderOffset = 0 | 5 | 10 | 15 | 30;

export type TabId = 'today' | 'week' | 'prayers' | 'alarms';

export type PrayerId = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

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

export interface PrayerTimeItem {
  id: PrayerId;
  name: string;
  arabicName: string;
  time: string; // HH:mm 24-hour format
  enabled: boolean;
  remindBefore: ReminderOffset;
  reciter: AzanReciter;
  notes: string;
}

export interface AppSettings {
  use24Hour: boolean;
  defaultSound: AlarmSound;
  defaultAzanReciter: AzanReciter;
  alarmVolume: number; // 0.5 to 1.0
  vibrationEnabled: boolean;
  autoRepeatMissed: boolean;
  notificationsEnabled: boolean;
  lastBackupAt: string | null;
}

export interface ExamMeta {
  title: string;
  startDate: string; // YYYY-MM-DD or ''
}

export type ConflictKind = 'exact' | 'overlap' | 'prayer';

export interface TimeConflict {
  kind: ConflictKind;
  targetId: string;
  targetTitle: string;
  targetStartTime: string;
  targetEndTime: string;
  sharedDays: DayIndex[]; // empty for prayer (applies every day)
}

export interface ActiveAlarm {
  kind: 'alarm' | 'reminder' | 'prayer';
  id: string;
  title: string;
  subtitle?: string;
  startTime: string;
  soundId: SoundId;
  soundLabel: string;
  durationSec: number;
  loopSound: boolean;
  triggeredAt: number;
  isTest?: boolean;
}

export interface SnoozedAlarm {
  itemId: string;
  kind: 'alarm' | 'prayer';
  wakeAt: number; // timestamp ms
}

export interface AlarmSoundMeta {
  id: AlarmSound;
  label: string;
  description: string;
  url: string;
  androidFile: string;
  durationSec: number;
}

export interface AzanReciterMeta {
  id: AzanReciter;
  label: string;
  origin: string;
  description: string;
  url: string;
  androidFile: string;
  durationSec: number;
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

export const ALARM_SOUNDS: AlarmSoundMeta[] = [
  {
    id: 'radar',
    label: 'Loud Radar',
    description: 'Sharp insistent wake-up pulse · 1 min',
    url: '/sounds/alarm_radar.mp3',
    androidFile: 'alarm_radar.mp3',
    durationSec: 60,
  },
  {
    id: 'siren',
    label: 'Wake-Up Siren',
    description: 'Rising and falling urgent siren · 1 min',
    url: '/sounds/alarm_siren.mp3',
    androidFile: 'alarm_siren.mp3',
    durationSec: 60,
  },
  {
    id: 'bell',
    label: 'Classic Alarm Bell',
    description: 'Rapid twin-bell metal ring · 1 min',
    url: '/sounds/alarm_bell.mp3',
    androidFile: 'alarm_bell.mp3',
    durationSec: 60,
  },
  {
    id: 'pulse',
    label: 'Urgent Beep',
    description: 'Piercing non-stop digital beeps · 1 min',
    url: '/sounds/alarm_pulse.mp3',
    androidFile: 'alarm_pulse.mp3',
    durationSec: 60,
  },
];

export const AZAN_RECITERS: AzanReciterMeta[] = [
  {
    id: 'alafasy',
    label: 'Mishary Rashid Al-Afasy',
    origin: 'Kuwait',
    description: 'Clear, melodic Adhan · 3m 54s',
    url: '/sounds/azan_alafasy.mp3',
    androidFile: 'azan_alafasy.mp3',
    durationSec: 234,
  },
  {
    id: 'makkah',
    label: 'Makkah (Al-Haram)',
    origin: 'Masjid al-Haram',
    description: 'Iconic Makkah call to prayer · 3m 22s',
    url: '/sounds/azan_makkah.mp3',
    androidFile: 'azan_makkah.mp3',
    durationSec: 202,
  },
  {
    id: 'qatami',
    label: 'Nasser Al-Qatami',
    origin: 'Saudi Arabia',
    description: 'Soulful, resonant recitation · 2m 12s',
    url: '/sounds/azan_qatami.mp3',
    androidFile: 'azan_qatami.mp3',
    durationSec: 132,
  },
];

export function normalizeSound(raw: unknown): AlarmSound {
  if (raw === 'radar' || raw === 'siren' || raw === 'bell' || raw === 'pulse') {
    return raw;
  }
  if (raw === 'chime') return 'radar';
  if (raw === 'morning') return 'bell';
  return 'radar';
}

export function normalizeAzanReciter(raw: unknown): AzanReciter {
  if (raw === 'alafasy' || raw === 'makkah' || raw === 'qatami') {
    return raw;
  }
  return 'alafasy';
}

export function getAlarmSoundMeta(sound: AlarmSound): AlarmSoundMeta {
  return ALARM_SOUNDS.find((s) => s.id === sound) || ALARM_SOUNDS[0];
}

export function getAzanReciterMeta(reciter: AzanReciter): AzanReciterMeta {
  return AZAN_RECITERS.find((r) => r.id === reciter) || AZAN_RECITERS[0];
}

export function getAnySoundMeta(soundId: SoundId): {
  label: string;
  url: string;
  androidFile: string;
  durationSec: number;
  isAzan: boolean;
} {
  const azan = AZAN_RECITERS.find((r) => r.id === soundId);
  if (azan) {
    return {
      label: azan.label,
      url: azan.url,
      androidFile: azan.androidFile,
      durationSec: azan.durationSec,
      isAzan: true,
    };
  }
  const alarm = getAlarmSoundMeta(soundId as AlarmSound);
  return {
    label: alarm.label,
    url: alarm.url,
    androidFile: alarm.androidFile,
    durationSec: alarm.durationSec,
    isAzan: false,
  };
}

export const REMINDER_OPTIONS: { value: ReminderOffset; label: string }[] = [
  { value: 0, label: 'At time only' },
  { value: 5, label: '5 min before' },
  { value: 10, label: '10 min before' },
  { value: 15, label: '15 min before' },
  { value: 30, label: '30 min before' },
];
