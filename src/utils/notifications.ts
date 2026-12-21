import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import {
  ALARM_SOUNDS,
  AZAN_RECITERS,
  getAnySoundMeta,
  type DayIndex,
  type PrayerTimeItem,
  type ScheduleItem,
  type SoundId,
} from '../types';
import { formatTime, minutesToHHMM, timeToMinutes } from './schedule';

export type PermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

let syncChain: Promise<void> = Promise.resolve();

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function channelIdForSound(soundId: SoundId): string {
  const isAzan = AZAN_RECITERS.some((r) => r.id === soundId);
  return isAzan ? `maipaint-azan-v2-${soundId}` : `maipaint-alarm-v2-${soundId}`;
}

function stableNotificationId(key: string): number {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0;
  }
  return Math.abs(hash % 2000000000) + 1;
}

/**
 * Creates MAX-importance Android notification channels for all 4 loud 1-min alarms
 * AND all 3 full Azan reciters so Android plays the exact bundled res/raw/*.mp3 sound.
 */
export async function ensureNativeChannels(): Promise<void> {
  if (!isNativeApp()) return;

  for (const meta of ALARM_SOUNDS) {
    try {
      await LocalNotifications.createChannel({
        id: channelIdForSound(meta.id),
        name: `MAIPAINT Alarm — ${meta.label}`,
        description: `Loud 1-minute alarm (${meta.label})`,
        importance: 5,
        visibility: 1,
        lights: true,
        lightColor: '#3B82F6',
        vibration: true,
        sound: meta.androidFile,
      });
    } catch {
      // Ignore
    }
  }

  for (const reciter of AZAN_RECITERS) {
    try {
      await LocalNotifications.createChannel({
        id: channelIdForSound(reciter.id),
        name: `MAIPAINT Azan — ${reciter.label}`,
        description: `Prayer Azan alert (${reciter.label})`,
        importance: 5,
        visibility: 1,
        lights: true,
        lightColor: '#3B82F6',
        vibration: true,
        sound: reciter.androidFile,
      });
    } catch {
      // Ignore
    }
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
      await ensureNativeChannels();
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
 * Syncs ONLY the currently ACTIVE timetable (Daily OR Exam — paused one stays silent!)
 * PLUS all enabled daily Prayer Times with their chosen Azan reciter.
 * Serialized through a promise queue so rapid edits never leave stale alarms.
 */
export function syncNativeAlarms(
  activeItems: ScheduleItem[],
  prayers: PrayerTimeItem[],
  use24Hour = false,
): Promise<void> {
  syncChain = syncChain
    .catch(() => undefined)
    .then(async () => {
      if (!isNativeApp()) return;
      try {
        const perm = await LocalNotifications.checkPermissions();
        if (perm.display !== 'granted') return;

        await ensureNativeChannels();

        const pending = await LocalNotifications.getPending();
        if (pending.notifications.length > 0) {
          await LocalNotifications.cancel({
            notifications: pending.notifications.map((n) => ({ id: n.id })),
          });
        }

        const toSchedule: Parameters<typeof LocalNotifications.schedule>[0]['notifications'] = [];

        // 1. Active timetable alarms (Daily or Exam)
        for (const item of activeItems) {
          if (!item.alarmEnabled) continue;
          const days: DayIndex[] = item.days.length === 0 ? [0, 1, 2, 3, 4, 5, 6] : item.days;
          const [h, m] = item.startTime.split(':').map(Number);
          if (Number.isNaN(h) || Number.isNaN(m)) continue;

          const soundMeta = getAnySoundMeta(item.sound);
          const prettyTime = formatTime(item.startTime, use24Hour);

          for (const day of days) {
            const weekday = day + 1;

            toSchedule.push({
              id: stableNotificationId(`task:${item.id}:${day}:alarm`),
              title: `ALARM: ${item.title}`,
              body: item.notes ? item.notes : `It's ${prettyTime} — tap to open and mark done.`,
              channelId: channelIdForSound(item.sound),
              sound: soundMeta.androidFile,
              ongoing: false,
              autoCancel: true,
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
                id: stableNotificationId(`task:${item.id}:${remDay}:rem`),
                title: `In ${item.remindBefore} min: ${item.title}`,
                body: `Scheduled at ${prettyTime}`,
                channelId: channelIdForSound(item.sound),
                sound: soundMeta.androidFile,
                schedule: {
                  on: { weekday: remDay + 1, hour: rh, minute: rm },
                  allowWhileIdle: true,
                },
                extra: { itemId: item.id, kind: 'reminder' },
              });
            }
          }
        }

        // 2. Daily Prayer Times (always active regardless of Daily/Exam mode!)
        for (const prayer of prayers) {
          if (!prayer.enabled) continue;
          const [h, m] = prayer.time.split(':').map(Number);
          if (Number.isNaN(h) || Number.isNaN(m)) continue;
          const soundMeta = getAnySoundMeta(prayer.reciter);
          const prettyTime = formatTime(prayer.time, use24Hour);

          toSchedule.push({
            id: stableNotificationId(`prayer:${prayer.id}:main`),
            title: `${prayer.name} Prayer (${prayer.arabicName})`,
            body: `It's time for ${prayer.name} prayer — ${prettyTime}`,
            channelId: channelIdForSound(prayer.reciter),
            sound: soundMeta.androidFile,
            autoCancel: true,
            schedule: {
              on: { hour: h, minute: m },
              allowWhileIdle: true,
            },
            extra: { prayerId: prayer.id, kind: 'prayer' },
          });

          if (prayer.remindBefore > 0) {
            const remHHMM = minutesToHHMM(timeToMinutes(prayer.time) - prayer.remindBefore);
            const [rh, rm] = remHHMM.split(':').map(Number);
            toSchedule.push({
              id: stableNotificationId(`prayer:${prayer.id}:rem`),
              title: `${prayer.name} prayer in ${prayer.remindBefore} min`,
              body: `Prepare for ${prayer.name} at ${prettyTime}`,
              channelId: channelIdForSound(prayer.reciter),
              sound: soundMeta.androidFile,
              schedule: {
                on: { hour: rh, minute: rm },
                allowWhileIdle: true,
              },
              extra: { prayerId: prayer.id, kind: 'reminder' },
            });
          }
        }

        if (toSchedule.length > 0) {
          await LocalNotifications.schedule({ notifications: toSchedule });
        }
      } catch {
        // Gracefully skip if device denies exact alarms
      }
    });
  return syncChain;
}

export function registerNotificationTapListener(
  onTap: (extra: { kind?: string; itemId?: string; prayerId?: string }) => void,
): () => void {
  if (!isNativeApp()) return () => undefined;
  let removed = false;
  let handle: { remove: () => Promise<void> } | null = null;
  void LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
    const extra = (event.notification?.extra || {}) as {
      kind?: string;
      itemId?: string;
      prayerId?: string;
    };
    onTap(extra);
  })
    .then((sub) => {
      if (removed) void sub.remove();
      else handle = sub;
    })
    .catch(() => undefined);

  return () => {
    removed = true;
    if (handle) void handle.remove();
  };
}

export async function showOriginalNotification(
  title: string,
  body: string,
  tag = 'maipaint-alert',
  soundId: SoundId = 'radar',
): Promise<boolean> {
  if (isNativeApp()) {
    try {
      await ensureNativeChannels();
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') return false;
      const meta = getAnySoundMeta(soundId);
      await LocalNotifications.schedule({
        notifications: [
          {
            id: Math.floor(Date.now() % 2000000000),
            title,
            body,
            channelId: channelIdForSound(soundId),
            sound: meta.androidFile,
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
          vibrate: [500, 200, 500],
        } as NotificationOptions);
        return true;
      }
    }
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag,
      requireInteraction: true,
    });
    return true;
  } catch {
    return false;
  }
}
