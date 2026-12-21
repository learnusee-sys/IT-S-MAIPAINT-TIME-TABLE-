import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  CalendarDays,
  Check,
  Clock,
  MoonStar,
  Plus,
  SlidersHorizontal,
  WifiOff,
} from 'lucide-react';
import { AlarmOverlay } from './components/AlarmOverlay';
import { AppLogo } from './components/AppLogo';
import { ItemModal } from './components/ItemModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { PrayersView } from './components/PrayersView';
import { SettingsView } from './components/SettingsView';
import { WeekView } from './components/WeekView';
import {
  DAY_META,
  getAlarmSoundMeta,
  getAzanReciterMeta,
  type ActiveAlarm,
  type AppSettings,
  type AzanReciter,
  type DayIndex,
  type PrayerId,
  type PrayerTimeItem,
  type ScheduleItem,
  type ScheduleMode,
  type SnoozedAlarm,
  type TabId,
} from './types';
import { startSoundPlayback, stopAlarmLoop, unlockAudio } from './utils/audio';
import {
  checkNotificationPermission,
  isNativeApp,
  requestNotificationPermission,
  showOriginalNotification,
  syncNativeAlarms,
  type PermissionState,
} from './utils/notifications';
import {
  createSampleExamSchedule,
  createSampleSchedule,
  formatClock,
  formatCountdown,
  formatDaysSummary,
  formatDuration,
  formatTime,
  getDateKey,
  getNextPrayer,
  getNextUpcomingItem,
  itemsForDay,
  minutesToHHMM,
  timeToMinutes,
} from './utils/schedule';
import {
  loadActiveMode,
  loadCompletedMap,
  loadDailyItems,
  loadExamItems,
  loadFiredKeys,
  loadPrayedMap,
  loadPrayers,
  loadSettings,
  loadSnoozes,
  saveActiveMode,
  saveCompletedMap,
  saveDailyItems,
  saveExamItems,
  saveFiredKeys,
  savePrayedMap,
  savePrayers,
  saveSettings,
  saveSnoozes,
} from './utils/storage';

export default function App() {
  const [activeMode, setActiveMode] = useState<ScheduleMode>(() => loadActiveMode());
  const [dailyItems, setDailyItems] = useState<ScheduleItem[]>(() => loadDailyItems());
  const [examItems, setExamItems] = useState<ScheduleItem[]>(() => loadExamItems());
  const [prayers, setPrayers] = useState<PrayerTimeItem[]>(() => loadPrayers());
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [completedMap, setCompletedMap] = useState<Record<string, string[]>>(() =>
    loadCompletedMap(),
  );
  const [prayedMap, setPrayedMap] = useState<Record<string, string[]>>(() => loadPrayedMap());
  const [snoozes, setSnoozes] = useState<SnoozedAlarm[]>(() => loadSnoozes());
  const [firedKeys, setFiredKeys] = useState<string[]>(() => loadFiredKeys());

  const [now, setNow] = useState<Date>(() => new Date());
  const [selectedDay, setSelectedDay] = useState<DayIndex>(() => new Date().getDay() as DayIndex);
  const [activeTab, setActiveTab] = useState<TabId>('today');
  const [permission, setPermission] = useState<PermissionState>('default');
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ScheduleItem | null>(null);
  const [modalDefaultDay, setModalDefaultDay] = useState<DayIndex>(
    () => new Date().getDay() as DayIndex,
  );
  const [activeAlarm, setActiveAlarm] = useState<ActiveAlarm | null>(null);
  const [missedNotice, setMissedNotice] = useState<string>('');

  const items = activeMode === 'exam' ? examItems : dailyItems;
  const setItems = activeMode === 'exam' ? setExamItems : setDailyItems;

  const todayDay = now.getDay() as DayIndex;
  const todayKey = getDateKey(now);
  const completedToday = useMemo(
    () => new Set(completedMap[todayKey] || []),
    [completedMap, todayKey],
  );
  const prayedToday = useMemo(() => new Set(prayedMap[todayKey] || []), [prayedMap, todayKey]);

  // Persist everything safely on device
  useEffect(() => saveActiveMode(activeMode), [activeMode]);
  useEffect(() => saveDailyItems(dailyItems), [dailyItems]);
  useEffect(() => saveExamItems(examItems), [examItems]);
  useEffect(() => savePrayers(prayers), [prayers]);
  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => saveCompletedMap(completedMap), [completedMap]);
  useEffect(() => savePrayedMap(prayedMap), [prayedMap]);
  useEffect(() => saveSnoozes(snoozes), [snoozes]);
  useEffect(() => saveFiredKeys(firedKeys), [firedKeys]);

  // Sync ONLY the active timetable + all enabled Prayer Times to native Android alarms
  useEffect(() => {
    if (permission === 'granted' && isNativeApp()) {
      void syncNativeAlarms(items, prayers);
    }
  }, [items, prayers, permission]);

  useEffect(() => {
    void checkNotificationPermission().then(setPermission);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Live clock tick every second + instant re-check when returning from background
  useEffect(() => {
    const syncClock = () => setNow(new Date());
    const id = window.setInterval(syncClock, 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') syncClock();
    };
    window.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', syncClock);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', syncClock);
    };
  }, []);

  useEffect(() => () => stopAlarmLoop(), []);

  const triggerTaskAlarm = useCallback(
    (item: ScheduleItem, kind: 'alarm' | 'reminder', isTest = false) => {
      const soundMeta = getAlarmSoundMeta(item.sound);
      setMissedNotice('');
      setActiveAlarm({
        kind,
        id: item.id,
        title: item.title,
        subtitle:
          kind === 'reminder'
            ? `Starts in ${item.remindBefore} min (${formatTime(item.startTime, settings.use24Hour)})`
            : item.notes || `Scheduled for ${formatTime(item.startTime, settings.use24Hour)}`,
        startTime: item.startTime,
        soundId: item.sound,
        soundLabel: soundMeta.label,
        durationSec: 60,
        loopSound: true,
        triggeredAt: Date.now(),
        isTest,
      });
      startSoundPlayback(item.sound, {
        loop: true,
        vibrate: settings.vibrationEnabled,
        volume: settings.alarmVolume,
      });
      void showOriginalNotification(
        kind === 'reminder' ? `Upcoming: ${item.title}` : `ALARM: ${item.title}`,
        kind === 'reminder'
          ? `Starts in ${item.remindBefore} min (${formatTime(item.startTime, settings.use24Hour)})`
          : item.notes || `It's ${formatTime(item.startTime, settings.use24Hour)} — tap to stop.`,
        `maipaint-${item.id}-${kind}`,
        item.sound,
      );
    },
    [settings.alarmVolume, settings.use24Hour, settings.vibrationEnabled],
  );

  const triggerPrayerAzan = useCallback(
    (prayer: PrayerTimeItem, kind: 'prayer' | 'reminder', isTest = false) => {
      const reciterMeta = getAzanReciterMeta(prayer.reciter);
      setMissedNotice('');
      setActiveAlarm({
        kind: kind === 'reminder' ? 'reminder' : 'prayer',
        id: prayer.id,
        title: `${prayer.name} Prayer (${prayer.arabicName})`,
        subtitle:
          kind === 'reminder'
            ? `In ${prayer.remindBefore} min (${formatTime(prayer.time, settings.use24Hour)})`
            : prayer.notes || `Time for ${prayer.name} prayer`,
        startTime: prayer.time,
        soundId: prayer.reciter,
        soundLabel: reciterMeta.label,
        durationSec: kind === 'reminder' ? 30 : reciterMeta.durationSec,
        loopSound: false,
        triggeredAt: Date.now(),
        isTest,
      });
      startSoundPlayback(prayer.reciter, {
        loop: false,
        vibrate: settings.vibrationEnabled,
        volume: settings.alarmVolume,
        onEnded: () => {
          stopAlarmLoop();
          setActiveAlarm(null);
        },
      });
      void showOriginalNotification(
        kind === 'reminder'
          ? `${prayer.name} prayer in ${prayer.remindBefore} min`
          : `${prayer.name} Prayer (${prayer.arabicName})`,
        `Azan · ${reciterMeta.label}`,
        `maipaint-prayer-${prayer.id}-${kind}`,
        prayer.reciter,
      );
    },
    [settings.alarmVolume, settings.use24Hour, settings.vibrationEnabled],
  );

  // Unified Alarm Engine: Active timetable (Daily OR Exam) + Always-active Prayer Times
  useEffect(() => {
    const currentDay = now.getDay() as DayIndex;
    const currentDateKey = getDateKey(now);
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const nowMs = now.getTime();

    // 1. Snoozed or auto-repeated alerts
    const dueSnooze = snoozes.find((s) => nowMs >= s.wakeAt);
    if (dueSnooze) {
      setSnoozes((prev) => prev.filter((s) => !(s.itemId === dueSnooze.itemId && s.kind === dueSnooze.kind)));
      if (!activeAlarm) {
        if (dueSnooze.kind === 'prayer') {
          const targetPrayer = prayers.find((p) => p.id === dueSnooze.itemId);
          if (targetPrayer) triggerPrayerAzan(targetPrayer, 'prayer');
        } else {
          const targetTask = items.find((i) => i.id === dueSnooze.itemId);
          if (targetTask) triggerTaskAlarm(targetTask, 'alarm');
        }
      }
      return;
    }

    if (activeAlarm) return;

    // 2. Always check daily Prayer Times
    for (const prayer of prayers) {
      if (!prayer.enabled) continue;
      const pMinutes = timeToMinutes(prayer.time);
      const diff = nowMinutes - pMinutes;
      if (diff >= 0 && diff <= 2) {
        const key = `${currentDateKey}:prayer:${prayer.id}:${prayer.time}`;
        if (!firedKeys.includes(key)) {
          setFiredKeys((prev) => [...prev, key]);
          triggerPrayerAzan(prayer, 'prayer');
          return;
        }
      }
      if (prayer.remindBefore > 0) {
        const remMin = pMinutes - prayer.remindBefore;
        if (remMin >= 0) {
          const remDiff = nowMinutes - remMin;
          if (remDiff >= 0 && remDiff <= 1) {
            const remHHMM = minutesToHHMM(remMin);
            const key = `${currentDateKey}:prayer:${prayer.id}:rem:${remHHMM}`;
            if (!firedKeys.includes(key)) {
              setFiredKeys((prev) => [...prev, key]);
              triggerPrayerAzan(prayer, 'reminder');
              return;
            }
          }
        }
      }
    }

    // 3. Check ONLY the currently active timetable (Daily OR Exam)
    const todayList = itemsForDay(items, currentDay);
    for (const item of todayList) {
      if (!item.alarmEnabled) continue;
      const startMinutes = timeToMinutes(item.startTime);
      const diffFromStart = nowMinutes - startMinutes;

      if (diffFromStart >= 0 && diffFromStart <= 2) {
        const key = `${currentDateKey}:${activeMode}:${item.id}:alarm:${item.startTime}`;
        if (!firedKeys.includes(key)) {
          setFiredKeys((prev) => [...prev, key]);
          triggerTaskAlarm(item, 'alarm');
          return;
        }
      }

      if (item.remindBefore > 0) {
        const reminderTotal = startMinutes - item.remindBefore;
        if (reminderTotal >= 0) {
          const remDiff = nowMinutes - reminderTotal;
          if (remDiff >= 0 && remDiff <= 1) {
            const remHHMM = minutesToHHMM(reminderTotal);
            const key = `${currentDateKey}:${activeMode}:${item.id}:rem:${remHHMM}`;
            if (!firedKeys.includes(key)) {
              setFiredKeys((prev) => [...prev, key]);
              triggerTaskAlarm(item, 'reminder');
              return;
            }
          }
        }
      }
    }
  }, [now, items, activeMode, prayers, firedKeys, snoozes, activeAlarm, triggerTaskAlarm, triggerPrayerAzan]);

  const handleRequestPermission = async () => {
    unlockAudio();
    const res = await requestNotificationPermission();
    setPermission(res);
    setSettings((prev) => ({ ...prev, notificationsEnabled: res === 'granted' }));
    if (res === 'granted' && isNativeApp()) {
      void syncNativeAlarms(items, prayers);
    }
  };

  const handleSwitchMode = (mode: ScheduleMode) => {
    if (mode === activeMode) return;
    setActiveMode(mode);
    setSnoozes((prev) => prev.filter((s) => s.kind === 'prayer'));
  };

  const handleSaveItem = (saved: ScheduleItem) => {
    setItems((prev) => {
      const exists = prev.some((item) => item.id === saved.id);
      return exists ? prev.map((item) => (item.id === saved.id ? saved : item)) : [...prev, saved];
    });
  };

  const handleDeleteItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    setSnoozes((prev) => prev.filter((s) => !(s.kind === 'alarm' && s.itemId === id)));
  };

  const handleToggleAlarm = (id: string) => {
    unlockAudio();
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, alarmEnabled: !item.alarmEnabled } : item)),
    );
  };

  const handleToggleComplete = (id: string) => {
    const key = `${activeMode}:${id}`;
    setCompletedMap((prev) => {
      const list = new Set(prev[todayKey] || []);
      if (list.has(key)) list.delete(key);
      else list.add(key);
      return { ...prev, [todayKey]: Array.from(list) };
    });
  };

  const handleTogglePrayed = (id: PrayerId) => {
    setPrayedMap((prev) => {
      const list = new Set(prev[todayKey] || []);
      if (list.has(id)) list.delete(id);
      else list.add(id);
      return { ...prev, [todayKey]: Array.from(list) };
    });
  };

  const handleUpdatePrayer = (id: PrayerId, patch: Partial<PrayerTimeItem>) => {
    setPrayers((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const handleSetDefaultReciter = (reciter: AzanReciter, applyToAll: boolean) => {
    setSettings((prev) => ({ ...prev, defaultAzanReciter: reciter }));
    if (applyToAll) {
      setPrayers((prev) => prev.map((p) => ({ ...p, reciter })));
    }
  };

  const handleStopAlarm = (markDone: boolean) => {
    stopAlarmLoop();
    if (activeAlarm && markDone && !activeAlarm.isTest) {
      if (activeAlarm.kind === 'prayer') {
        setPrayedMap((prev) => {
          const list = new Set(prev[todayKey] || []);
          list.add(activeAlarm.id);
          return { ...prev, [todayKey]: Array.from(list) };
        });
      } else {
        const key = `${activeMode}:${activeAlarm.id}`;
        setCompletedMap((prev) => {
          const list = new Set(prev[todayKey] || []);
          list.add(key);
          return { ...prev, [todayKey]: Array.from(list) };
        });
      }
    }
    setActiveAlarm(null);
  };

  const handleSnoozeAlarm = (minutes: number) => {
    stopAlarmLoop();
    if (activeAlarm && !activeAlarm.isTest) {
      const sKind = activeAlarm.kind === 'prayer' ? 'prayer' : 'alarm';
      setSnoozes((prev) => [
        ...prev.filter((s) => !(s.itemId === activeAlarm.id && s.kind === sKind)),
        { itemId: activeAlarm.id, kind: sKind, wakeAt: Date.now() + minutes * 60 * 1000 },
      ]);
    }
    setActiveAlarm(null);
  };

  const handleMissedAlarmTimeout = useCallback(() => {
    stopAlarmLoop();
    if (activeAlarm && !activeAlarm.isTest) {
      if (activeAlarm.kind !== 'prayer' && settings.autoRepeatMissed) {
        setSnoozes((prev) => [
          ...prev.filter((s) => !(s.itemId === activeAlarm.id && s.kind === 'alarm')),
          { itemId: activeAlarm.id, kind: 'alarm', wakeAt: Date.now() + 2 * 60 * 1000 },
        ]);
        setMissedNotice(`Missed "${activeAlarm.title}" — will ring again in 2 minutes.`);
      } else if (activeAlarm.kind !== 'prayer') {
        setMissedNotice(`Missed alarm: "${activeAlarm.title}".`);
      }
    }
    setActiveAlarm(null);
  }, [activeAlarm, settings.autoRepeatMissed]);

  const handleOpenAdd = (day: DayIndex = selectedDay) => {
    unlockAudio();
    setEditingItem(null);
    setModalDefaultDay(day);
    setModalOpen(true);
  };

  const handleOpenEdit = (item: ScheduleItem) => {
    unlockAudio();
    setEditingItem(item);
    setModalDefaultDay(selectedDay);
    setModalOpen(true);
  };

  const handleTestAlarm = () => {
    unlockAudio();
    triggerTaskAlarm(
      {
        id: '__test__',
        title: 'Test alarm ringing',
        startTime: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
        endTime: '',
        days: [todayDay],
        alarmEnabled: true,
        remindBefore: 0,
        sound: settings.defaultSound,
        notes: "Your IT'S MAIPAINT PLANNER 1-minute alarm is working.",
        createdAt: Date.now(),
      },
      'alarm',
      true,
    );
  };

  const handleTestAzan = (reciter: AzanReciter) => {
    unlockAudio();
    const target = prayers[0] || {
      id: 'fajr' as PrayerId,
      name: 'Fajr',
      arabicName: 'الفجر',
      time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
      enabled: true,
      remindBefore: 0 as const,
      reciter,
      notes: 'Test Azan call to prayer',
    };
    triggerPrayerAzan({ ...target, reciter, notes: 'Testing Azan audio & alert' }, 'prayer', true);
  };

  const handleTestNotification = async () => {
    return showOriginalNotification(
      "IT'S MAIPAINT PLANNER",
      'Notifications are ready for your Daily, Exam, and Prayer alerts.',
      'maipaint-test',
      settings.defaultSound,
    );
  };

  const selectedItems = useMemo(() => itemsForDay(items, selectedDay), [items, selectedDay]);
  const todayItems = useMemo(() => itemsForDay(items, todayDay), [items, todayDay]);
  const completedSetForMode = useMemo(() => {
    const out = new Set<string>();
    completedToday.forEach((entry) => {
      const prefix = `${activeMode}:`;
      if (entry.startsWith(prefix)) out.add(entry.slice(prefix.length));
    });
    return out;
  }, [completedToday, activeMode]);

  const completedCount = todayItems.filter((item) => completedSetForMode.has(item.id)).length;
  const progressPct =
    todayItems.length > 0 ? Math.round((completedCount / todayItems.length) * 100) : 0;

  const nextUpcoming = useMemo(
    () => getNextUpcomingItem(items, now, completedSetForMode),
    [items, now, completedSetForMode],
  );
  const nextPrayer = useMemo(() => getNextPrayer(prayers, now, prayedToday), [prayers, now, prayedToday]);

  const clock = formatClock(now, settings.use24Hour);
  const dateLabel = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  const isViewingToday = selectedDay === todayDay;

  return (
    <div className="min-h-dvh bg-white text-slate-900">
      {/* Compact Sticky Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-100 bg-white/95 backdrop-blur-md pt-safe">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:gap-8">
          <button
            type="button"
            onClick={() => {
              setActiveTab('today');
              setSelectedDay(todayDay);
            }}
            className="flex min-w-0 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <AppLogo size={32} className="rounded-lg" />
            <span className="truncate text-sm font-bold tracking-tight text-slate-900 sm:text-base">
              IT'S MAIPAINT PLANNER
            </span>
          </button>

          {/* Desktop 4 clean text navigation links */}
          <nav className="hidden items-center gap-7 lg:flex" aria-label="Main navigation">
            {(
              [
                { id: 'today', label: 'Today' },
                { id: 'week', label: 'Week' },
                { id: 'prayers', label: 'Prayers' },
                { id: 'alarms', label: 'Alarms' },
              ] as { id: TabId; label: string }[]
            ).map((navItem) => (
              <button
                key={navItem.id}
                type="button"
                onClick={() => setActiveTab(navItem.id)}
                className={`shrink-0 whitespace-nowrap border-b-2 py-4 text-sm font-medium transition-colors ${
                  activeTab === navItem.id
                    ? 'border-blue-500 text-blue-600'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {navItem.label}
              </button>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>
            <button
              type="button"
              onClick={() => handleOpenAdd(selectedDay)}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-blue-500 px-3.5 text-sm font-semibold text-white transition-colors hover:bg-blue-600 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 sm:px-4"
            >
              <Plus className="h-4 w-4" />
              <span>Add</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 pb-24 pt-5 sm:px-6 lg:pb-12 lg:pt-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-10">
          {/* Left Rail */}
          <aside className="space-y-4 lg:sticky lg:top-20 lg:w-80 lg:shrink-0">
            <div className="rounded-3xl bg-blue-500 p-5 text-white sm:p-6">
              <p className="text-xs font-medium text-blue-100">
                {dateLabel} · {activeMode === 'exam' ? 'Exam mode' : 'Daily mode'}
              </p>

              <div className="mt-2 flex items-baseline gap-1.5">
                <span className="font-clock text-4xl font-semibold tracking-tight sm:text-5xl">
                  {clock.time}
                </span>
                <div className="flex flex-col text-xs font-medium leading-tight text-blue-100">
                  {clock.period && <span>{clock.period}</span>}
                  <span className="font-clock opacity-80">{clock.seconds}</span>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-3 border-t border-white/15 pt-4 sm:grid-cols-2 lg:grid-cols-1">
                <div>
                  <p className="text-xs text-blue-100">
                    Next task · {nextUpcoming ? formatCountdown(nextUpcoming.minutesUntil) : 'Done'}
                  </p>
                  <p className="mt-0.5 truncate text-sm font-semibold text-white">
                    {nextUpcoming ? nextUpcoming.item.title : 'All caught up'}
                  </p>
                  {nextUpcoming && (
                    <p className="font-clock text-xs text-blue-100">
                      {formatTime(nextUpcoming.item.startTime, settings.use24Hour)}
                    </p>
                  )}
                </div>

                {nextPrayer && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('prayers')}
                    className="rounded-xl bg-white/10 px-3 py-2 text-left transition-colors hover:bg-white/15"
                  >
                    <p className="text-xs text-blue-100">
                      Next prayer · {formatCountdown(nextPrayer.minutesUntil)}
                    </p>
                    <p className="mt-0.5 flex items-baseline justify-between gap-2 text-sm font-semibold text-white">
                      <span>{nextPrayer.prayer.name}</span>
                      <span className="font-clock text-xs font-medium text-blue-100">
                        {formatTime(nextPrayer.prayer.time, settings.use24Hour)}
                      </span>
                    </p>
                  </button>
                )}
              </div>
            </div>

            {/* Today's Progress */}
            {todayItems.length > 0 && activeTab === 'today' && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-semibold text-slate-900">
                    {activeMode === 'exam' ? 'Exam progress' : "Today's progress"}
                  </span>
                  <span className="font-clock text-xs font-medium text-blue-600">
                    {completedCount}/{todayItems.length}
                  </span>
                </div>
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-blue-50">
                  <div
                    className="h-full origin-left rounded-full bg-blue-500 transition-transform duration-300"
                    style={{ transform: `scaleX(${progressPct / 100})` }}
                  />
                </div>
              </div>
            )}

            {/* Gentle Notification Prompt */}
            {permission !== 'granted' && permission !== 'unsupported' && activeTab === 'today' && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/70 p-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">Turn on alarms</p>
                  <p className="text-xs text-slate-600">Allow alerts for tasks & Azan.</p>
                </div>
                <button
                  type="button"
                  onClick={handleRequestPermission}
                  className="inline-flex h-10 shrink-0 items-center whitespace-nowrap rounded-xl bg-blue-500 px-3.5 text-xs font-semibold text-white hover:bg-blue-600"
                >
                  Allow
                </button>
              </div>
            )}
          </aside>

          {/* Right Main Workspace */}
          <div className="min-w-0 flex-1">
            {missedNotice && (
              <div
                role="status"
                className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-blue-700"
              >
                <span>{missedNotice}</span>
                <button
                  type="button"
                  onClick={() => setMissedNotice('')}
                  className="shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-100"
                >
                  Dismiss
                </button>
              </div>
            )}

            {activeTab === 'today' && (
              <section aria-label="Daily or Exam timetable" className="space-y-5">
                {/* Switchable Daily vs Exam Mode Bar */}
                <div className="flex flex-col justify-between gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 sm:flex-row sm:items-center sm:px-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      {activeMode === 'exam' ? 'Exam timetable is active' : 'Daily timetable is active'}
                    </p>
                    <p className="text-xs text-slate-500">
                      {activeMode === 'exam'
                        ? `Daily paused (${dailyItems.length} saved) · Switch back when exams end`
                        : `Exam paused (${examItems.length} saved) · Switch on during exams`}
                    </p>
                  </div>

                  <div className="grid shrink-0 grid-cols-2 gap-1 rounded-xl bg-slate-200/70 p-1">
                    <button
                      type="button"
                      onClick={() => handleSwitchMode('daily')}
                      className={`h-9 whitespace-nowrap rounded-lg px-4 text-xs font-semibold transition-colors ${
                        activeMode === 'daily'
                          ? 'bg-blue-500 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Daily
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchMode('exam')}
                      className={`h-9 whitespace-nowrap rounded-lg px-4 text-xs font-semibold transition-colors ${
                        activeMode === 'exam'
                          ? 'bg-blue-500 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Exam
                    </button>
                  </div>
                </div>

                {/* Horizontal 7-Day Selector */}
                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
                  {DAY_META.map((day) => {
                    const active = selectedDay === day.index;
                    const isToday = day.index === todayDay;
                    const count = itemsForDay(items, day.index).length;
                    return (
                      <button
                        key={day.index}
                        type="button"
                        onClick={() => setSelectedDay(day.index)}
                        className={`flex min-h-[56px] min-w-[50px] flex-1 flex-col items-center justify-center rounded-2xl px-2 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                          active
                            ? 'bg-blue-500 text-white'
                            : isToday
                              ? 'bg-blue-50 text-blue-600 hover:bg-blue-100'
                              : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <span className="text-xs font-semibold">{day.short}</span>
                        <span
                          className={`font-clock mt-0.5 text-[11px] ${
                            active ? 'text-blue-100' : 'text-slate-400'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Day Heading */}
                <div className="flex items-end justify-between gap-4 border-b border-slate-100 pb-3">
                  <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                      {isViewingToday ? 'Today' : DAY_META[selectedDay].full}
                    </h1>
                    <p className="mt-0.5 text-sm text-slate-500">
                      {activeMode === 'exam' ? 'Exam timetable' : 'Daily timetable'} ·{' '}
                      {selectedItems.length} {selectedItems.length === 1 ? 'activity' : 'activities'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenAdd(selectedDay)}
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-blue-200 bg-white px-3.5 text-sm font-medium text-blue-600 transition-colors hover:bg-blue-50"
                  >
                    <Plus className="h-4 w-4" />
                    New task
                  </button>
                </div>

                {/* Timetable List */}
                {selectedItems.length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-slate-200 bg-slate-50/50 px-6 py-12 text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                      <Clock className="h-6 w-6" />
                    </div>
                    <h2 className="mt-4 text-base font-bold text-slate-900">
                      No {activeMode === 'exam' ? 'exam' : 'daily'} tasks for {DAY_META[selectedDay].full}
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Add your schedule with loud 1-minute alarms and notifications.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleOpenAdd(selectedDay)}
                      className="mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-blue-500 px-5 text-sm font-semibold text-white hover:bg-blue-600"
                    >
                      <Plus className="h-4 w-4" />
                      Add {activeMode === 'exam' ? 'exam task' : 'activity'}
                    </button>
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
                    {selectedItems.map((item) => {
                      const done = isViewingToday && completedSetForMode.has(item.id);
                      const duration = formatDuration(item.startTime, item.endTime);
                      const daysLabel = formatDaysSummary(item.days);

                      return (
                        <li
                          key={item.id}
                          className={`flex items-center gap-2 px-3 py-3 transition-colors sm:gap-3 sm:px-5 sm:py-4 ${
                            done ? 'bg-slate-50/70' : 'hover:bg-blue-50/30'
                          }`}
                        >
                          {isViewingToday ? (
                            <button
                              type="button"
                              onClick={() => handleToggleComplete(item.id)}
                              aria-label={done ? `Mark ${item.title} incomplete` : `Mark ${item.title} done`}
                              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                            >
                              <span
                                className={`flex h-6 w-6 items-center justify-center rounded-full border-2 transition-colors ${
                                  done
                                    ? 'border-blue-500 bg-blue-500 text-white'
                                    : 'border-slate-300 bg-white'
                                }`}
                              >
                                {done && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                              </span>
                            </button>
                          ) : (
                            <div className="h-11 w-2 shrink-0" aria-hidden="true" />
                          )}

                          <button
                            type="button"
                            onClick={() => handleOpenEdit(item)}
                            className="flex min-w-0 flex-1 flex-col gap-1 rounded-lg py-1 text-left sm:flex-row sm:items-center sm:gap-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                          >
                            <div className="flex shrink-0 items-baseline gap-1.5 sm:w-28 sm:flex-col sm:gap-0">
                              <span
                                className={`font-clock text-sm font-semibold sm:text-base ${
                                  done ? 'text-slate-400' : 'text-blue-600'
                                }`}
                              >
                                {formatTime(item.startTime, settings.use24Hour)}
                              </span>
                              {item.endTime ? (
                                <span className="font-clock text-xs text-slate-400">
                                  to {formatTime(item.endTime, settings.use24Hour)}
                                </span>
                              ) : duration ? (
                                <span className="text-xs text-slate-400">{duration}</span>
                              ) : null}
                            </div>

                            <div className="min-w-0 flex-1">
                              <p
                                className={`truncate text-base font-semibold ${
                                  done ? 'text-slate-400 line-through' : 'text-slate-900'
                                }`}
                              >
                                {item.title}
                              </p>
                              <p className="mt-0.5 truncate text-xs text-slate-500">
                                {daysLabel}
                                {duration ? ` · ${duration}` : ''}
                                {item.alarmEnabled
                                  ? ` · ${getAlarmSoundMeta(item.sound).label}${item.remindBefore > 0 ? ` (${item.remindBefore}m early)` : ''}`
                                  : ' · Silent'}
                              </p>
                              {item.notes && !done && (
                                <p className="mt-0.5 truncate text-xs text-slate-400">{item.notes}</p>
                              )}
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleAlarm(item.id)}
                            aria-label={item.alarmEnabled ? `Mute alarm for ${item.title}` : `Enable alarm for ${item.title}`}
                            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                              item.alarmEnabled
                                ? 'text-blue-600 hover:bg-blue-50'
                                : 'text-slate-300 hover:bg-slate-100 hover:text-slate-500'
                            }`}
                          >
                            {item.alarmEnabled ? (
                              <Bell className="h-5 w-5" />
                            ) : (
                              <BellOff className="h-5 w-5" />
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            )}

            {activeTab === 'week' && (
              <WeekView
                items={items}
                activeMode={activeMode}
                todayDay={todayDay}
                use24Hour={settings.use24Hour}
                onSwitchMode={handleSwitchMode}
                onSelectDay={(day) => {
                  setSelectedDay(day);
                  setActiveTab('today');
                }}
                onEditItem={handleOpenEdit}
                onAddForDay={(day) => handleOpenAdd(day)}
              />
            )}

            {activeTab === 'prayers' && (
              <PrayersView
                prayers={prayers}
                prayedToday={prayedToday}
                defaultReciter={settings.defaultAzanReciter}
                use24Hour={settings.use24Hour}
                alarmVolume={settings.alarmVolume}
                onUpdatePrayer={handleUpdatePrayer}
                onTogglePrayed={handleTogglePrayed}
                onSetDefaultReciter={handleSetDefaultReciter}
                onTestAzan={handleTestAzan}
              />
            )}

            {activeTab === 'alarms' && (
              <SettingsView
                activeMode={activeMode}
                dailyItems={dailyItems}
                examItems={examItems}
                prayers={prayers}
                settings={settings}
                completedMap={completedMap}
                prayedMap={prayedMap}
                permission={permission}
                onRequestPermission={handleRequestPermission}
                onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
                onTestAlarm={handleTestAlarm}
                onTestNotification={handleTestNotification}
                onImportFullData={(payload) => {
                  if (payload.activeMode) setActiveMode(payload.activeMode);
                  if (payload.dailyItems) setDailyItems(payload.dailyItems);
                  if (payload.examItems) setExamItems(payload.examItems);
                  if (payload.prayers) setPrayers(payload.prayers);
                  if (payload.settings) {
                    setSettings((prev) => ({ ...prev, ...payload.settings }));
                  }
                  if (payload.completedMap) setCompletedMap(payload.completedMap);
                  if (payload.prayedMap) setPrayedMap(payload.prayedMap);
                }}
                onClearMode={(mode) => {
                  if (mode === 'exam') setExamItems([]);
                  else setDailyItems([]);
                  setSnoozes((prev) => prev.filter((s) => s.kind === 'prayer'));
                }}
                onRestoreSamples={(mode) => {
                  if (mode === 'exam') setExamItems(createSampleExamSchedule());
                  else setDailyItems(createSampleSchedule());
                }}
              />
            )}
          </div>
        </div>
      </main>

      {/* Mobile Fixed Bottom Tab Bar — 4 clean balanced tabs */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe lg:hidden"
      >
        <div className="grid h-14 grid-cols-4 items-center">
          <button
            type="button"
            onClick={() => setActiveTab('today')}
            className={`flex h-full flex-col items-center justify-center gap-0.5 transition-colors ${
              activeTab === 'today' ? 'text-blue-600' : 'text-slate-500'
            }`}
          >
            <Clock className="h-5 w-5" />
            <span className="text-[11px] font-semibold">Today</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('week')}
            className={`flex h-full flex-col items-center justify-center gap-0.5 transition-colors ${
              activeTab === 'week' ? 'text-blue-600' : 'text-slate-500'
            }`}
          >
            <CalendarDays className="h-5 w-5" />
            <span className="text-[11px] font-semibold">Week</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('prayers')}
            className={`flex h-full flex-col items-center justify-center gap-0.5 transition-colors ${
              activeTab === 'prayers' ? 'text-blue-600' : 'text-slate-500'
            }`}
          >
            <MoonStar className="h-5 w-5" />
            <span className="text-[11px] font-semibold">Prayers</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('alarms')}
            className={`flex h-full flex-col items-center justify-center gap-0.5 transition-colors ${
              activeTab === 'alarms' ? 'text-blue-600' : 'text-slate-500'
            }`}
          >
            <SlidersHorizontal className="h-5 w-5" />
            <span className="text-[11px] font-semibold">Alarms</span>
          </button>
        </div>
      </nav>

      {/* Offline indicator */}
      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-20 left-4 right-4 z-50 mx-auto flex max-w-xs items-center justify-center gap-2 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-medium text-white shadow-lg lg:bottom-4 lg:left-4 lg:right-auto lg:mx-0"
        >
          <WifiOff className="h-3.5 w-3.5 text-blue-300" />
          Offline mode — saved data & audio ready
        </div>
      )}

      {/* Add / Edit Activity Modal */}
      <ItemModal
        isOpen={modalOpen}
        initialItem={editingItem}
        defaultDay={modalDefaultDay}
        defaultSound={settings.defaultSound}
        alarmVolume={settings.alarmVolume}
        activeMode={activeMode}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveItem}
        onDelete={handleDeleteItem}
      />

      {/* Full-Screen Alarm / Prayer Azan Overlay */}
      <AlarmOverlay
        alarm={activeAlarm}
        use24Hour={settings.use24Hour}
        autoRepeatMissed={settings.autoRepeatMissed}
        onStop={handleStopAlarm}
        onSnooze={handleSnoozeAlarm}
        onMissedTimeout={handleMissedAlarmTimeout}
      />
    </div>
  );
}
