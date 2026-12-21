import {
  normalizeAzanReciter,
  normalizeSound,
  type AppSettings,
  type ExamMeta,
  type PrayerTimeItem,
  type ScheduleItem,
  type ScheduleMode,
  type SnoozedAlarm,
} from '../types';
import {
  createDefaultPrayerTimes,
  createSampleExamSchedule,
  createSampleSchedule,
} from './schedule';

const ITEMS_KEY = 'maipaint_planner_items_v1';
const EXAM_ITEMS_KEY = 'maipaint_planner_exam_items_v1';
const EXAM_META_KEY = 'maipaint_planner_exam_meta_v1';
const ACTIVE_MODE_KEY = 'maipaint_planner_active_mode_v1';
const PRAYERS_KEY = 'maipaint_planner_prayers_v1';
const SETTINGS_KEY = 'maipaint_planner_settings_v1';
const COMPLETED_KEY = 'maipaint_planner_completed_v1';
const PRAYED_KEY = 'maipaint_planner_prayed_v1';
const FIRED_KEY = 'maipaint_planner_fired_v1';
const SNOOZE_KEY = 'maipaint_planner_snooze_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  use24Hour: false,
  defaultSound: 'radar',
  defaultAzanReciter: 'alafasy',
  alarmVolume: 1.0,
  vibrationEnabled: true,
  autoRepeatMissed: true,
  notificationsEnabled: false,
  lastBackupAt: null,
};

function sanitizeItems(rawItems: unknown[]): ScheduleItem[] {
  return rawItems
    .filter(
      (item): item is ScheduleItem =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as ScheduleItem).id === 'string' &&
        typeof (item as ScheduleItem).title === 'string' &&
        typeof (item as ScheduleItem).startTime === 'string',
    )
    .map((item) => ({
      ...item,
      sound: normalizeSound(item.sound),
    }));
}

function sanitizePrayers(rawPrayers: unknown[]): PrayerTimeItem[] {
  const defaults = createDefaultPrayerTimes();
  return defaults.map((def) => {
    const match = rawPrayers.find(
      (p) => p && typeof p === 'object' && (p as PrayerTimeItem).id === def.id,
    ) as Partial<PrayerTimeItem> | undefined;
    if (!match) return def;
    return {
      ...def,
      time: typeof match.time === 'string' && /^\d{2}:\d{2}$/.test(match.time) ? match.time : def.time,
      enabled: typeof match.enabled === 'boolean' ? match.enabled : def.enabled,
      remindBefore:
        match.remindBefore === 0 ||
        match.remindBefore === 5 ||
        match.remindBefore === 10 ||
        match.remindBefore === 15 ||
        match.remindBefore === 30
          ? match.remindBefore
          : def.remindBefore,
      reciter: normalizeAzanReciter(match.reciter),
      notes: typeof match.notes === 'string' ? match.notes : def.notes,
    };
  });
}

export function loadDailyItems(): ScheduleItem[] {
  try {
    const raw = localStorage.getItem(ITEMS_KEY);
    if (!raw) {
      const sample = createSampleSchedule();
      localStorage.setItem(ITEMS_KEY, JSON.stringify(sample));
      return sample;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? sanitizeItems(parsed) : [];
  } catch {
    return createSampleSchedule();
  }
}

export function saveDailyItems(items: ScheduleItem[]): void {
  try {
    localStorage.setItem(ITEMS_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadExamItems(): ScheduleItem[] {
  try {
    const raw = localStorage.getItem(EXAM_ITEMS_KEY);
    if (!raw) {
      const sample = createSampleExamSchedule();
      localStorage.setItem(EXAM_ITEMS_KEY, JSON.stringify(sample));
      return sample;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? sanitizeItems(parsed) : [];
  } catch {
    return createSampleExamSchedule();
  }
}

export function saveExamItems(items: ScheduleItem[]): void {
  try {
    localStorage.setItem(EXAM_ITEMS_KEY, JSON.stringify(items));
  } catch {
    // Ignore
  }
}

export const DEFAULT_EXAM_META: ExamMeta = {
  title: 'Upcoming exams',
  startDate: '',
};

export function loadExamMeta(): ExamMeta {
  try {
    const raw = localStorage.getItem(EXAM_META_KEY);
    if (!raw) return DEFAULT_EXAM_META;
    const parsed = JSON.parse(raw) as Partial<ExamMeta>;
    return {
      title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : DEFAULT_EXAM_META.title,
      startDate: typeof parsed.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.startDate) ? parsed.startDate : '',
    };
  } catch {
    return DEFAULT_EXAM_META;
  }
}

export function saveExamMeta(meta: ExamMeta): void {
  try {
    localStorage.setItem(EXAM_META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore
  }
}

export function loadActiveMode(): ScheduleMode {
  try {
    const raw = localStorage.getItem(ACTIVE_MODE_KEY);
    return raw === 'exam' ? 'exam' : 'daily';
  } catch {
    return 'daily';
  }
}

export function saveActiveMode(mode: ScheduleMode): void {
  try {
    localStorage.setItem(ACTIVE_MODE_KEY, mode);
  } catch {
    // Ignore
  }
}

export function loadPrayers(): PrayerTimeItem[] {
  try {
    const raw = localStorage.getItem(PRAYERS_KEY);
    if (!raw) {
      const defaults = createDefaultPrayerTimes();
      localStorage.setItem(PRAYERS_KEY, JSON.stringify(defaults));
      return defaults;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? sanitizePrayers(parsed) : createDefaultPrayerTimes();
  } catch {
    return createDefaultPrayerTimes();
  }
}

export function savePrayers(prayers: PrayerTimeItem[]): void {
  try {
    localStorage.setItem(PRAYERS_KEY, JSON.stringify(prayers));
  } catch {
    // Ignore
  }
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      defaultSound: normalizeSound(parsed.defaultSound),
      defaultAzanReciter: normalizeAzanReciter(parsed.defaultAzanReciter),
      alarmVolume:
        typeof parsed.alarmVolume === 'number'
          ? Math.max(0.5, Math.min(1, parsed.alarmVolume))
          : 1.0,
      lastBackupAt: typeof parsed.lastBackupAt === 'string' ? parsed.lastBackupAt : null,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}

function loadDateMap(key: string): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveDateMap(key: string, map: Record<string, string[]>): void {
  try {
    const keys = Object.keys(map).sort().slice(-30);
    const trimmed: Record<string, string[]> = {};
    for (const k of keys) trimmed[k] = map[k];
    localStorage.setItem(key, JSON.stringify(trimmed));
  } catch {
    // Ignore
  }
}

export const loadCompletedMap = (): Record<string, string[]> => loadDateMap(COMPLETED_KEY);
export const saveCompletedMap = (map: Record<string, string[]>): void => saveDateMap(COMPLETED_KEY, map);

export const loadPrayedMap = (): Record<string, string[]> => loadDateMap(PRAYED_KEY);
export const savePrayedMap = (map: Record<string, string[]>): void => saveDateMap(PRAYED_KEY, map);

export function loadFiredKeys(): string[] {
  try {
    const raw = localStorage.getItem(FIRED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-300) : [];
  } catch {
    return [];
  }
}

export function saveFiredKeys(keys: string[]): void {
  try {
    localStorage.setItem(FIRED_KEY, JSON.stringify(keys.slice(-300)));
  } catch {
    // Ignore
  }
}

export function loadSnoozes(): SnoozedAlarm[] {
  try {
    const raw = localStorage.getItem(SNOOZE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((s) => ({
      itemId: String(s.itemId || ''),
      kind: s.kind === 'prayer' ? 'prayer' : 'alarm',
      wakeAt: Number(s.wakeAt || 0),
    }));
  } catch {
    return [];
  }
}

export function saveSnoozes(snoozes: SnoozedAlarm[]): void {
  try {
    localStorage.setItem(SNOOZE_KEY, JSON.stringify(snoozes));
  } catch {
    // Ignore
  }
}

export interface FullBackupPayload {
  app: string;
  version: number;
  exportedAt: string;
  activeMode: ScheduleMode;
  dailyItems: ScheduleItem[];
  examItems: ScheduleItem[];
  examMeta?: ExamMeta;
  prayers: PrayerTimeItem[];
  settings: AppSettings;
  completedMap: Record<string, string[]>;
  prayedMap: Record<string, string[]>;
}

export function exportFullBackupJSON(payload: Omit<FullBackupPayload, 'app' | 'version' | 'exportedAt'>): string {
  const full: FullBackupPayload = {
    app: "IT'S MAIPAINT PLANNER",
    version: 2,
    exportedAt: new Date().toISOString(),
    ...payload,
  };
  return JSON.stringify(full, null, 2);
}

export function parseFullBackupJSON(raw: string): {
  activeMode?: ScheduleMode;
  dailyItems?: ScheduleItem[];
  examItems?: ScheduleItem[];
  examMeta?: ExamMeta;
  prayers?: PrayerTimeItem[];
  settings?: Partial<AppSettings>;
  completedMap?: Record<string, string[]>;
  prayedMap?: Record<string, string[]>;
} | null {
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return null;

    // Support both v2 full backups and legacy v1 backups (`data.items`)
    const hasV2 = Array.isArray(data.dailyItems) || Array.isArray(data.examItems) || Array.isArray(data.prayers);
    const hasV1 = Array.isArray(data.items);
    if (!hasV2 && !hasV1) return null;

    const rawExamMeta = data.examMeta as Partial<ExamMeta> | undefined;
    const examMeta: ExamMeta | undefined =
      rawExamMeta && typeof rawExamMeta === 'object'
        ? {
            title:
              typeof rawExamMeta.title === 'string' && rawExamMeta.title.trim()
                ? rawExamMeta.title.trim()
                : DEFAULT_EXAM_META.title,
            startDate:
              typeof rawExamMeta.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawExamMeta.startDate)
                ? rawExamMeta.startDate
                : '',
          }
        : undefined;

    return {
      activeMode: data.activeMode === 'exam' ? 'exam' : data.activeMode === 'daily' ? 'daily' : undefined,
      dailyItems: Array.isArray(data.dailyItems)
        ? sanitizeItems(data.dailyItems)
        : hasV1
          ? sanitizeItems(data.items)
          : undefined,
      examItems: Array.isArray(data.examItems) ? sanitizeItems(data.examItems) : undefined,
      examMeta,
      prayers: Array.isArray(data.prayers) ? sanitizePrayers(data.prayers) : undefined,
      settings: data.settings && typeof data.settings === 'object' ? data.settings : undefined,
      completedMap: data.completedMap && typeof data.completedMap === 'object' ? data.completedMap : undefined,
      prayedMap: data.prayedMap && typeof data.prayedMap === 'object' ? data.prayedMap : undefined,
    };
  } catch {
    return null;
  }
}
