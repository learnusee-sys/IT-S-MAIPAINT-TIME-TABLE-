import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { DayIndex, ScheduleItem } from '../types';
import { minutesToHHMM, timeToMinutes } from './schedule';

const ALARM_CHANNEL_ID = 'maipaint-alarms';

export type PermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function stableNotificationId(itemId: string, day: DayIndex, kind: 'alarm' | 'reminder'): number {
  let hash = 0;
  const seed = `${itemId}:${day}:${kind}`;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(hash % 2000000000) + 1;
}

export async function ensureNativeChannel(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await LocalNotifications.createChannel({
      id: ALARM_CHANNEL_ID,
      name: "IT'S MAIPAINT Alarms",
      description: 'Daily timetable alarms and reminders',
      importance: 5,
      visibility: 1,
      lights: true,
      lightColor: '#1452D9',
      vibration: true,
    });
  } catch {
    // Channel already exists or unsupported API level
  }
}

export async function checkNotificationPermission(): Promise<PermissionState> {
  if (isNativeApp()) {
    try {
      const res = await LocalNotifications.checkPermissions();
      if (res.display === 'granted') return 'granted';
      if (res.display === 'denied') return 'denied';
      return 'default';
    } catch {
      return 'unsupported';
    }
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission as PermissionState;
}

export async function requestNotificationPermission(): Promise<PermissionState> {
  if (isNativeApp()) {
    try {
      await ensureNativeChannel();
      const res = await LocalNotifications.requestPermissions();
      if (res.display === 'granted') return 'granted';
      if (res.display === 'denied') return 'denied';
      return 'default';
    } catch {
      return 'unsupported';
    }
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const permission = await Notification.requestPermission();
    return permission as PermissionState;
  } catch {
    return 'denied';
  }
}

/**
 * Syncs all timetable alarms and pre-reminders with native Android
 * LocalNotifications so alarms ring even when the APK is closed.
 */
export async function syncNativeAlarms(items: ScheduleItem[]): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;

    await ensureNativeChannel();

    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({
        notifications: pending.notifications.map((n) => ({ id: n.id })),
      });
    }

    const toSchedule: Parameters<typeof LocalNotifications.schedule>[0]['notifications'] = [];

    for (const item of items) {
      if (!item.alarmEnabled) continue;
      const days: DayIndex[] = item.days.length === 0 ? [0, 1, 2, 3, 4, 5, 6] : item.days;
      const [h, m] = item.startTime.split(':').map(Number);
      if (Number.isNaN(h) || Number.isNaN(m)) continue;

      for (const day of days) {
        // Capacitor weekday uses 1 = Sunday ... 7 = Saturday
        const weekday = day + 1;

        toSchedule.push({
          id: stableNotificationId(item.id, day, 'alarm'),
          title: item.title,
          body: item.notes ? item.notes : `It's ${item.startTime} — scheduled on IT'S MAIPAINT PLANNER`,
          channelId: ALARM_CHANNEL_ID,
          schedule: {
            on: { weekday, hour: h, minute: m },
            allowWhileIdle: true,
          },
          extra: { itemId: item.id, kind: 'alarm' },
        });

        if (item.remindBefore > 0) {
          const total = timeToMinutes(item.startTime) - item.remindBefore;
          const remDay = total < 0 ? (((day - 1) + 7) % 7) as DayIndex : day;
          const remHHMM = minutesToHHMM(total);
          const [rh, rm] = remHHMM.split(':').map(Number);
          toSchedule.push({
            id: stableNotificationId(item.id, remDay, 'reminder'),
            title: `In ${item.remindBefore} min: ${item.title}`,
            body: `Starts at ${item.startTime}`,
            channelId: ALARM_CHANNEL_ID,
            schedule: {
              on: { weekday: remDay + 1, hour: rh, minute: rm },
              allowWhileIdle: true,
            },
            extra: { itemId: item.id, kind: 'reminder' },
          });
        }
      }
    }

    if (toSchedule.length > 0) {
      await LocalNotifications.schedule({ notifications: toSchedule });
    }
  } catch {
    // Gracefully skip if device denies exact alarms
  }
}

export async function showOriginalNotification(
  title: string,
  body: string,
  tag = 'maipaint-alert',
): Promise<boolean> {
  if (isNativeApp()) {
    try {
      await ensureNativeChannel();
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') return false;
      await LocalNotifications.schedule({
        notifications: [
          {
            id: Math.floor(Date.now() % 2000000000),
            title,
            body,
            channelId: ALARM_CHANNEL_ID,
            schedule: { at: new Date(Date.now() + 250), allowWhileIdle: true },
          },
        ],
      });
      return true;
    } catch {
      return false;
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag,
          requireInteraction: true,
          renotify: true,
        } as NotificationOptions);
        return true;
      }
    }
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag,
    });
    return true;
  } catch {
    return false;
  }
}
