import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  CalendarDays,
  Check,
  Clock,
  Plus,
  SlidersHorizontal,
  WifiOff,
} from 'lucide-react';
import { AlarmOverlay } from './components/AlarmOverlay';
import { AppLogo } from './components/AppLogo';
import { ItemModal } from './components/ItemModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SettingsView } from './components/SettingsView';
import { WeekView } from './components/WeekView';
import {
  DAY_META,
  getAlarmSoundMeta,
  type ActiveAlarm,
  type AppSettings,
  type DayIndex,
  type ScheduleItem,
  type SnoozedAlarm,
  type TabId,
} from './types';
import { startAlarmLoop, stopAlarmLoop, unlockAudio } from './utils/audio';
import {
  checkNotificationPermission,
  isNativeApp,
  requestNotificationPermission,
  showOriginalNotification,
  syncNativeAlarms,
  type PermissionState,
} from './utils/notifications';
import {
  createSampleSchedule,
  formatClock,
  formatCountdown,
  formatDaysSummary,
  formatDuration,
  formatTime,
  getDateKey,
  getNextUpcomingItem,
  itemsForDay,
  minutesToHHMM,
  timeToMinutes,
} from './utils/schedule';
import {
  loadCompletedMap,
  loadFiredKeys,
  loadItems,
  loadSettings,
  loadSnoozes,
  saveCompletedMap,
  saveFiredKeys,
  saveItems,
  saveSettings,
  saveSnoozes,
} from './utils/storage';

export default function App() {
  const [items, setItems] = useState<ScheduleItem[]>(() => loadItems());
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [completedMap, setCompletedMap] = useState<Record<string, string[]>>(() =>
    loadCompletedMap(),
  );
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

  const todayDay = now.getDay() as DayIndex;
  const todayKey = getDateKey(now);
  const completedToday = useMemo(
    () => new Set(completedMap[todayKey] || []),
    [completedMap, todayKey],
  );

  // Persist changes
  useEffect(() => {
    saveItems(items);
  }, [items]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveCompletedMap(completedMap);
  }, [completedMap]);

  useEffect(() => {
    saveSnoozes(snoozes);
  }, [snoozes]);

  useEffect(() => {
    saveFiredKeys(firedKeys);
  }, [firedKeys]);

  // Sync native Android alarms when items or permission change
  useEffect(() => {
    if (permission === 'granted' && isNativeApp()) {
      void syncNativeAlarms(items);
    }
  }, [items, permission]);

  // Check notification permission on mount & track connectivity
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

  // Stop ringing audio on unmount
  useEffect(() => {
    return () => stopAlarmLoop();
  }, []);

  const triggerAlarm = useCallback(
    (item: ScheduleItem, kind: 'alarm' | 'reminder', label: string) => {
      setMissedNotice('');
      setActiveAlarm({ item, kind, triggeredAt: Date.now(), label });
      startAlarmLoop(item.sound, settings.vibrationEnabled, settings.alarmVolume);
      void showOriginalNotification(
        kind === 'reminder' ? `Upcoming: ${item.title}` : `ALARM: ${item.title}`,
        kind === 'reminder'
          ? `Starts in ${item.remindBefore} min (${formatTime(item.startTime, settings.use24Hour)})`
          : item.notes || `It's ${formatTime(item.startTime, settings.use24Hour)} — tap to stop or mark done.`,
        `maipaint-${item.id}-${kind}`,
        item.sound,
      );
    },
    [settings.alarmVolume, settings.use24Hour, settings.vibrationEnabled],
  );

  // Check scheduled alarms, reminders, snoozes, and missed alarms (up to 2 min window)
  useEffect(() => {
    const currentDay = now.getDay() as DayIndex;
    const currentDateKey = getDateKey(now);
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const nowMs = now.getTime();

    // 1. Snoozed or auto-repeated alarms
    const dueSnooze = snoozes.find((s) => nowMs >= s.wakeAt);
    if (dueSnooze) {
      setSnoozes((prev) => prev.filter((s) => s.itemId !== dueSnooze.itemId));
      const target = items.find((i) => i.id === dueSnooze.itemId);
      if (target && !activeAlarm) {
        triggerAlarm(target, 'alarm', 'Alarm repeat');
      }
      return;
    }

    if (activeAlarm) return;

    const todayList = itemsForDay(items, currentDay);
    for (const item of todayList) {
      if (!item.alarmEnabled) continue;

      const startMinutes = timeToMinutes(item.startTime);
      const diffFromStart = nowMinutes - startMinutes;

      // Fire exact minute AND catch up up to 2 minutes late if phone just woke up
      if (diffFromStart >= 0 && diffFromStart <= 2) {
        const key = `${currentDateKey}:${item.id}:alarm:${item.startTime}`;
        if (!firedKeys.includes(key)) {
          setFiredKeys((prev) => [...prev, key]);
          triggerAlarm(item, 'alarm', diffFromStart === 0 ? "It's time" : 'Missed alarm');
          break;
        }
      }

      // Advance reminder notification
      if (item.remindBefore > 0) {
        const reminderTotal = startMinutes - item.remindBefore;
        if (reminderTotal >= 0) {
          const remDiff = nowMinutes - reminderTotal;
          if (remDiff >= 0 && remDiff <= 1) {
            const remHHMM = minutesToHHMM(reminderTotal);
            const key = `${currentDateKey}:${item.id}:reminder:${remHHMM}`;
            if (!firedKeys.includes(key)) {
              setFiredKeys((prev) => [...prev, key]);
              triggerAlarm(item, 'reminder', `In ${item.remindBefore} min`);
              break;
            }
          }
        }
      }
    }
  }, [now, items, firedKeys, snoozes, activeAlarm, triggerAlarm]);

  const handleRequestPermission = async () => {
    unlockAudio();
    const res = await requestNotificationPermission();
    setPermission(res);
    setSettings((prev) => ({ ...prev, notificationsEnabled: res === 'granted' }));
    if (res === 'granted' && isNativeApp()) {
      void syncNativeAlarms(items);
    }
  };

  const handleSaveItem = (saved: ScheduleItem) => {
    setItems((prev) => {
      const exists = prev.some((item) => item.id === saved.id);
      if (exists) {
        return prev.map((item) => (item.id === saved.id ? saved : item));
      }
      return [...prev, saved];
    });
  };

  const handleDeleteItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    setSnoozes((prev) => prev.filter((s) => s.itemId !== id));
  };

  const handleToggleAlarm = (id: string) => {
    unlockAudio();
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, alarmEnabled: !item.alarmEnabled } : item)),
    );
  };

  const handleToggleComplete = (id: string) => {
    setCompletedMap((prev) => {
      const list = new Set(prev[todayKey] || []);
      if (list.has(id)) list.delete(id);
      else list.add(id);
      return { ...prev, [todayKey]: Array.from(list) };
    });
  };

  const handleStopAlarm = (markDone: boolean) => {
    stopAlarmLoop();
    if (activeAlarm && markDone && activeAlarm.item.id !== '__test__') {
      setCompletedMap((prev) => {
        const list = new Set(prev[todayKey] || []);
        list.add(activeAlarm.item.id);
        return { ...prev, [todayKey]: Array.from(list) };
      });
    }
    setActiveAlarm(null);
  };

  const handleSnoozeAlarm = (minutes: number) => {
    stopAlarmLoop();
    if (activeAlarm && activeAlarm.item.id !== '__test__') {
      setSnoozes((prev) => [
        ...prev.filter((s) => s.itemId !== activeAlarm.item.id),
        { itemId: activeAlarm.item.id, wakeAt: Date.now() + minutes * 60 * 1000 },
      ]);
    }
    setActiveAlarm(null);
  };

  const handleMissedAlarmTimeout = useCallback(() => {
    stopAlarmLoop();
    if (activeAlarm && activeAlarm.item.id !== '__test__') {
      if (settings.autoRepeatMissed) {
        setSnoozes((prev) => [
          ...prev.filter((s) => s.itemId !== activeAlarm.item.id),
          { itemId: activeAlarm.item.id, wakeAt: Date.now() + 2 * 60 * 1000 },
        ]);
        setMissedNotice(`Missed "${activeAlarm.item.title}" — will ring again in 2 minutes.`);
      } else {
        setMissedNotice(`Missed alarm: "${activeAlarm.item.title}".`);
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
    const sampleItem: ScheduleItem = {
      id: '__test__',
      title: 'Test alarm ringing',
      startTime: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
      endTime: '',
      days: [todayDay],
      alarmEnabled: true,
      remindBefore: 0,
      sound: settings.defaultSound,
      notes: "Your IT'S MAIPAINT PLANNER alarm is working properly.",
      createdAt: Date.now(),
    };
    triggerAlarm(sampleItem, 'alarm', 'Test alarm');
  };

  const handleTestNotification = async () => {
    return showOriginalNotification(
      "IT'S MAIPAINT PLANNER",
      'Loud 1-minute alarm notifications are ready for your timetable.',
      'maipaint-test',
      settings.defaultSound,
    );
  };

  const selectedItems = useMemo(
    () => itemsForDay(items, selectedDay),
    [items, selectedDay],
  );
  const todayItems = useMemo(() => itemsForDay(items, todayDay), [items, todayDay]);
  const completedCount = todayItems.filter((item) => completedToday.has(item.id)).length;
  const progressPct = todayItems.length > 0 ? Math.round((completedCount / todayItems.length) * 100) : 0;

  const nextUpcoming = useMemo(
    () => getNextUpcomingItem(items, now, completedToday),
    [items, now, completedToday],
  );

  const clock = formatClock(now, settings.use24Hour);
  const dateLabel = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  const isViewingToday = selectedDay === todayDay;

  return (
    <div className="min-h-dvh bg-white text-slate-900">
      {/* Compact Sticky Top Bar — 56px, clean 3-zone contract */}
      <header className="sticky top-0 z-30 border-b border-slate-100 bg-white/95 backdrop-blur-md pt-safe">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:gap-8">
          {/* Zone 1: Brand lockup */}
          <button
            type="button"
            onClick={() => {
              setActiveTab('today');
              setSelectedDay(todayDay);
            }}
            className="flex min-w-0 items-center gap-2.5 whitespace-nowrap shrink-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-lg"
          >
            <AppLogo size={32} className="rounded-lg" />
            <span className="truncate font-bold tracking-tight text-slate-900 text-sm sm:text-base">
              IT'S MAIPAINT PLANNER
            </span>
          </button>

          {/* Zone 2: Desktop clean text navigation */}
          <nav className="hidden items-center gap-7 lg:flex" aria-label="Main navigation">
            <button
              type="button"
              onClick={() => setActiveTab('today')}
              className={`whitespace-nowrap shrink-0 border-b-2 py-4 text-sm font-medium transition-colors ${
                activeTab === 'today'
                  ? 'border-blue-700 text-blue-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('week')}
              className={`whitespace-nowrap shrink-0 border-b-2 py-4 text-sm font-medium transition-colors ${
                activeTab === 'week'
                  ? 'border-blue-700 text-blue-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Week
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('alarms')}
              className={`whitespace-nowrap shrink-0 border-b-2 py-4 text-sm font-medium transition-colors ${
                activeTab === 'alarms'
                  ? 'border-blue-700 text-blue-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Alarms
            </button>
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex shrink-0 items-center gap-2">
            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>
            <button
              type="button"
              onClick={() => handleOpenAdd(selectedDay)}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-blue-700 px-3.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 sm:px-4"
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
          {/* Left Rail: Live Clock, Next Alarm, Daily Progress */}
          <aside className="space-y-4 lg:sticky lg:top-20 lg:w-80 lg:shrink-0">
            {/* Live Clock Royal Blue Anchor */}
            <div className="rounded-3xl bg-blue-700 p-5 text-white sm:p-6">
              <p className="text-xs font-medium text-blue-100">{dateLabel}</p>

              <div className="mt-2 flex items-baseline gap-1.5">
                <span className="font-clock text-4xl font-semibold tracking-tight sm:text-5xl">
                  {clock.time}
                </span>
                <div className="flex flex-col text-xs font-medium text-blue-100 leading-tight">
                  {clock.period && <span>{clock.period}</span>}
                  <span className="font-clock opacity-80">{clock.seconds}</span>
                </div>
              </div>

              {nextUpcoming ? (
                <div className="mt-5 border-t border-white/15 pt-4">
                  <p className="text-xs text-blue-100">
                    Next · {formatCountdown(nextUpcoming.minutesUntil)}
                  </p>
                  <p className="mt-0.5 truncate text-sm font-semibold text-white">
                    {nextUpcoming.item.title}
                  </p>
                  <p className="font-clock mt-0.5 text-xs text-blue-100">
                    {formatTime(nextUpcoming.item.startTime, settings.use24Hour)}
                  </p>
                </div>
              ) : (
                <div className="mt-5 border-t border-white/15 pt-4">
                  <p className="text-sm font-medium text-blue-50">
                    All caught up for today.
                  </p>
                </div>
              )}
            </div>

            {/* Today's Progress Bar (Desktop & compact mobile) */}
            {todayItems.length > 0 && activeTab === 'today' && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-semibold text-slate-900">Today's progress</span>
                  <span className="font-clock text-xs font-medium text-blue-700">
                    {completedCount}/{todayItems.length}
                  </span>
                </div>
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-blue-50">
                  <div
                    className="h-full rounded-full bg-blue-700 transition-transform duration-300 origin-left"
                    style={{ transform: `scaleX(${progressPct / 100})` }}
                  />
                </div>
              </div>
            )}

            {/* Gentle Notification Enable Prompt (only when not granted) */}
            {permission !== 'granted' && permission !== 'unsupported' && activeTab === 'today' && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/70 p-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">Turn on alarms</p>
                  <p className="text-xs text-slate-600">Allow notifications to alert you on time.</p>
                </div>
                <button
                  type="button"
                  onClick={handleRequestPermission}
                  className="inline-flex h-10 shrink-0 items-center whitespace-nowrap rounded-xl bg-blue-700 px-3.5 text-xs font-semibold text-white hover:bg-blue-800"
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
                className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-blue-900"
              >
                <span>{missedNotice}</span>
                <button
                  type="button"
                  onClick={() => setMissedNotice('')}
                  className="shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                >
                  Dismiss
                </button>
              </div>
            )}

            {activeTab === 'today' && (
              <section aria-label="Daily timetable" className="space-y-5">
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
                        className={`flex min-h-[56px] min-w-[50px] flex-1 flex-col items-center justify-center rounded-2xl px-2 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                          active
                            ? 'bg-blue-700 text-white'
                            : isToday
                              ? 'bg-blue-50 text-blue-800 hover:bg-blue-100'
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
                      {DAY_META[selectedDay].full} · {selectedItems.length}{' '}
                      {selectedItems.length === 1 ? 'activity' : 'activities'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenAdd(selectedDay)}
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-blue-200 bg-white px-3.5 text-sm font-medium text-blue-700 transition-colors hover:bg-blue-50"
                  >
                    <Plus className="h-4 w-4" />
                    New task
                  </button>
                </div>

                {/* Timetable List */}
                {selectedItems.length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-slate-200 bg-slate-50/50 px-6 py-12 text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
                      <Clock className="h-6 w-6" />
                    </div>
                    <h2 className="mt-4 text-base font-bold text-slate-900">
                      No tasks for {DAY_META[selectedDay].full}
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Add your first daily activity with an alarm and notification.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleOpenAdd(selectedDay)}
                      className="mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-blue-700 px-5 text-sm font-semibold text-white hover:bg-blue-800"
                    >
                      <Plus className="h-4 w-4" />
                      Add activity
                    </button>
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
                    {selectedItems.map((item) => {
                      const done = isViewingToday && completedToday.has(item.id);
                      const duration = formatDuration(item.startTime, item.endTime);
                      const daysLabel = formatDaysSummary(item.days);

                      return (
                        <li
                          key={item.id}
                          className={`flex items-center gap-2 px-3 py-3 transition-colors sm:gap-3 sm:px-5 sm:py-4 ${
                            done ? 'bg-slate-50/70' : 'hover:bg-blue-50/30'
                          }`}
                        >
                          {/* Checkmark toggle */}
                          {isViewingToday ? (
                            <button
                              type="button"
                              onClick={() => handleToggleComplete(item.id)}
                              aria-label={done ? `Mark ${item.title} incomplete` : `Mark ${item.title} done`}
                              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                            >
                              <span
                                className={`flex h-6 w-6 items-center justify-center rounded-full border-2 transition-colors ${
                                  done
                                    ? 'border-blue-700 bg-blue-700 text-white'
                                    : 'border-slate-300 bg-white'
                                }`}
                              >
                                {done && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                              </span>
                            </button>
                          ) : (
                            <div className="h-11 w-2 shrink-0" aria-hidden="true" />
                          )}

                          {/* Main clickable row to edit */}
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(item)}
                            className="flex min-w-0 flex-1 flex-col gap-1 py-1 text-left sm:flex-row sm:items-center sm:gap-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-lg"
                          >
                            {/* Tabular Time Column */}
                            <div className="flex shrink-0 items-baseline gap-1.5 sm:w-28 sm:flex-col sm:gap-0">
                              <span
                                className={`font-clock text-sm font-semibold sm:text-base ${
                                  done ? 'text-slate-400' : 'text-blue-700'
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

                            {/* Title + clean unboxed metadata */}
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

                          {/* Alarm Quick Toggle */}
                          <button
                            type="button"
                            onClick={() => handleToggleAlarm(item.id)}
                            aria-label={item.alarmEnabled ? `Mute alarm for ${item.title}` : `Enable alarm for ${item.title}`}
                            title={item.alarmEnabled ? 'Alarm on — tap to mute' : 'Alarm off — tap to enable'}
                            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                              item.alarmEnabled
                                ? 'text-blue-700 hover:bg-blue-50'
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
                todayDay={todayDay}
                use24Hour={settings.use24Hour}
                onSelectDay={(day) => {
                  setSelectedDay(day);
                  setActiveTab('today');
                }}
                onEditItem={handleOpenEdit}
                onAddForDay={(day) => handleOpenAdd(day)}
              />
            )}

            {activeTab === 'alarms' && (
              <SettingsView
                items={items}
                settings={settings}
                permission={permission}
                onRequestPermission={handleRequestPermission}
                onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
                onTestAlarm={handleTestAlarm}
                onTestNotification={handleTestNotification}
                onImportData={(newItems, newSettings) => {
                  setItems(newItems);
                  if (newSettings) {
                    setSettings((prev) => ({ ...prev, ...newSettings }));
                  }
                }}
                onClearAll={() => {
                  setItems([]);
                  setSnoozes([]);
                }}
                onRestoreSamples={() => setItems(createSampleSchedule())}
              />
            )}
          </div>
        </div>
      </main>

      {/* Mobile Fixed Bottom Tab Bar (56px height — stays well under 15% sticky cap) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe lg:hidden"
      >
        <div className="grid h-14 grid-cols-3 items-center">
          <button
            type="button"
            onClick={() => setActiveTab('today')}
            className={`flex h-full flex-col items-center justify-center gap-0.5 transition-colors ${
              activeTab === 'today' ? 'text-blue-700' : 'text-slate-500'
            }`}
          >
            <Clock className="h-5 w-5" />
            <span className="text-[11px] font-semibold">Today</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('week')}
            className={`flex h-full flex-col items-center justify-center gap-0.5 transition-colors ${
              activeTab === 'week' ? 'text-blue-700' : 'text-slate-500'
            }`}
          >
            <CalendarDays className="h-5 w-5" />
            <span className="text-[11px] font-semibold">Week</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('alarms')}
            className={`flex h-full flex-col items-center justify-center gap-0.5 transition-colors ${
              activeTab === 'alarms' ? 'text-blue-700' : 'text-slate-500'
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
          Offline mode — saved timetable ready
        </div>
      )}

      {/* Add / Edit Activity Modal / Bottom Sheet */}
      <ItemModal
        isOpen={modalOpen}
        initialItem={editingItem}
        defaultDay={modalDefaultDay}
        defaultSound={settings.defaultSound}
        alarmVolume={settings.alarmVolume}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveItem}
        onDelete={handleDeleteItem}
      />

      {/* Active Ringing Alarm Screen */}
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
