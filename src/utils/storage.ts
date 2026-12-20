import { normalizeSound, type AppSettings, type ScheduleItem, type SnoozedAlarm } from '../types';
import { createSampleSchedule } from './schedule';

const ITEMS_KEY = 'maipaint_planner_items_v1';
const SETTINGS_KEY = 'maipaint_planner_settings_v1';
const COMPLETED_KEY = 'maipaint_planner_completed_v1';
const FIRED_KEY = 'maipaint_planner_fired_v1';
const SNOOZE_KEY = 'maipaint_planner_snooze_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  use24Hour: false,
  defaultSound: 'radar',
  alarmVolume: 1.0,
  vibrationEnabled: true,
  autoRepeatMissed: true,
  notificationsEnabled: false,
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

export function loadItems(): ScheduleItem[] {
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

export function saveItems(items: ScheduleItem[]): void {
  try {
    localStorage.setItem(ITEMS_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors gracefully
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
      alarmVolume:
        typeof parsed.alarmVolume === 'number'
          ? Math.max(0.5, Math.min(1, parsed.alarmVolume))
          : 1.0,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCompletedMap(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(COMPLETED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveCompletedMap(map: Record<string, string[]>): void {
  try {
    const keys = Object.keys(map).sort().slice(-30);
    const trimmed: Record<string, string[]> = {};
    for (const k of keys) trimmed[k] = map[k];
    localStorage.setItem(COMPLETED_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore
  }
}

export function loadFiredKeys(): string[] {
  try {
    const raw = localStorage.getItem(FIRED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-250) : [];
  } catch {
    return [];
  }
}

export function saveFiredKeys(keys: string[]): void {
  try {
    localStorage.setItem(FIRED_KEY, JSON.stringify(keys.slice(-250)));
  } catch {
    // Ignore
  }
}

export function loadSnoozes(): SnoozedAlarm[] {
  try {
    const raw = localStorage.getItem(SNOOZE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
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

export function exportBackupJSON(items: ScheduleItem[], settings: AppSettings): string {
  return JSON.stringify(
    {
      app: "IT'S MAIPAINT PLANNER",
      exportedAt: new Date().toISOString(),
      items,
      settings,
    },
    null,
    2,
  );
}

export function parseBackupJSON(
  raw: string,
): { items: ScheduleItem[]; settings?: Partial<AppSettings> } | null {
  try {
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.items)) return null;
    const valid = sanitizeItems(data.items);
    return {
      items: valid,
      settings: data.settings && typeof data.settings === 'object' ? data.settings : undefined,
    };
  } catch {
    return null;
  }
}
