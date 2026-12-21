import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  CalendarDays,
  Check,
  Clock,
  MoonStar,
  Plus,
  Search,
  SlidersHorizontal,
  Timer,
  Undo2,
  WifiOff,
  X,
} from 'lucide-react';
import { AlarmOverlay } from './components/AlarmOverlay';
import { AppLogo } from './components/AppLogo';
import { FocusTimerModal } from './components/FocusTimerModal';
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
  type ExamMeta,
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
  registerNotificationTapListener,
  requestNotificationPermission,
  showOriginalNotification,
  syncNativeAlarms,
  type PermissionState,
} from './utils/notifications';
import {
  createSampleExamSchedule,
  createSampleSchedule,
  findNextFreeTime,
  formatClock,
  formatCountdown,
  formatDaysSummary,
  formatDuration,
  formatTime,
  generateId,
  getDateKey,
  getDayConflictMap,
  getDurationMinutes,
  getExamDaysRemaining,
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
  loadExamMeta,
  loadFiredKeys,
  loadPrayedMap,
  loadPrayers,
  loadSettings,
  loadSnoozes,
  saveActiveMode,
  saveCompletedMap,
  saveDailyItems,
  saveExamItems,
  saveExamMeta,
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
  const [examMeta, setExamMeta] = useState<ExamMeta>(() => loadExamMeta());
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
  const [toast, setToast] = useState<{ message: string; undoItem?: ScheduleItem; undoMode?: ScheduleMode } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [listFilter, setListFilter] = useState<'all' | 'alarms' | 'conflicts'>('all');
  const [focusState, setFocusState] = useState<{ open: boolean; title?: string; minutes?: number }>({
    open: false,
  });
  const [editingExamDate, setEditingExamDate] = useState(false);

  const items = activeMode === 'exam' ? examItems : dailyItems;
  const setItems = activeMode === 'exam' ? setExamItems : setDailyItems;

  const showToast = useCallback(
    (message: string, undoItem?: ScheduleItem, undoMode?: ScheduleMode) => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      setToast({ message, undoItem, undoMode });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, undoItem ? 6000 : 3500);
    },
    [],
  );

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
  useEffect(() => saveExamMeta(examMeta), [examMeta]);
  useEffect(() => savePrayers(prayers), [prayers]);
  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => saveCompletedMap(completedMap), [completedMap]);
  useEffect(() => savePrayedMap(prayedMap), [prayedMap]);
  useEffect(() => saveSnoozes(snoozes), [snoozes]);
  useEffect(() => saveFiredKeys(firedKeys), [firedKeys]);

  // Sync ONLY the active timetable + all enabled Prayer Times to native Android alarms
  useEffect(() => {
    if (permission === 'granted' && isNativeApp()) {
      void syncNativeAlarms(items, prayers, settings.use24Hour);
    }
  }, [items, prayers, permission, settings.use24Hour]);

  // Open the right view when the user taps a native Android alarm or Azan notification
  useEffect(() => {
    return registerNotificationTapListener((extra) => {
      if (extra.kind === 'prayer' || extra.prayerId) {
        setActiveTab('prayers');
      } else {
        setActiveTab('today');
        setSelectedDay(new Date().getDay() as DayIndex);
      }
    });
  }, []);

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

  useEffect(() => {
    return () => {
      stopAlarmLoop();
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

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
          setFiredKeys((prev) => [...prev.slice(-299), key]);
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
              setFiredKeys((prev) => [...prev.slice(-299), key]);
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
          setFiredKeys((prev) => [...prev.slice(-299), key]);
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
              setFiredKeys((prev) => [...prev.slice(-299), key]);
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
      void syncNativeAlarms(items, prayers, settings.use24Hour);
    }
  };

  const handleSwitchMode = (mode: ScheduleMode) => {
    if (mode === activeMode) return;
    setActiveMode(mode);
    setSearchQuery('');
    setListFilter('all');
    setEditingExamDate(false);
    setSnoozes((prev) => prev.filter((s) => s.kind === 'prayer'));
  };

  const handleSaveItem = (saved: ScheduleItem) => {
    setItems((prev) => {
      const exists = prev.some((item) => item.id === saved.id);
      return exists ? prev.map((item) => (item.id === saved.id ? saved : item)) : [...prev, saved];
    });
  };

  const handleDeleteItem = (id: string) => {
    const removed = items.find((item) => item.id === id);
    const modeSnapshot = activeMode;
    setItems((prev) => prev.filter((item) => item.id !== id));
    setSnoozes((prev) => prev.filter((s) => !(s.kind === 'alarm' && s.itemId === id)));
    if (removed) {
      showToast(`Deleted "${removed.title}"`, removed, modeSnapshot);
    }
  };

  const handleDuplicateItem = (source: ScheduleItem) => {
    const dur = getDurationMinutes(source.startTime, source.endTime);
    const free = findNextFreeTime(
      source.startTime,
      dur,
      source.days,
      items,
      prayers,
    );
    const copy: ScheduleItem = {
      ...source,
      id: generateId(),
      startTime: free ? free.startTime : source.startTime,
      endTime: free ? free.endTime : source.endTime,
      createdAt: Date.now(),
    };
    setItems((prev) => [...prev, copy]);
    showToast(
      free
        ? `Copied to free slot ${formatTime(free.startTime, settings.use24Hour)}`
        : `Duplicated "${source.title}"`,
    );
  };

  const handleUndoDelete = () => {
    if (!toast?.undoItem) return;
    const restored = toast.undoItem;
    const targetMode = toast.undoMode || activeMode;
    if (targetMode === 'exam') {
      setExamItems((prev) => [...prev, restored]);
    } else {
      setDailyItems((prev) => [...prev, restored]);
    }
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    setToast(null);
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
      if (activeAlarm.kind === 'alarm' && settings.autoRepeatMissed) {
        setSnoozes((prev) => [
          ...prev.filter((s) => !(s.itemId === activeAlarm.id && s.kind === 'alarm')),
          { itemId: activeAlarm.id, kind: 'alarm', wakeAt: Date.now() + 2 * 60 * 1000 },
        ]);
        setMissedNotice(`Missed "${activeAlarm.title}" — will ring again in 2 minutes.`);
      } else if (activeAlarm.kind === 'alarm') {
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
  const selectedConflictInfo = useMemo(
    () => getDayConflictMap(items, prayers, selectedDay),
    [items, prayers, selectedDay],
  );
  const dayClashCounts = useMemo(() => {
    return DAY_META.map((d) => getDayConflictMap(items, prayers, d.index).taskClashCount);
  }, [items, prayers]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return selectedItems.filter((item) => {
      if (q) {
        const hay = `${item.title} ${item.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (listFilter === 'alarms') return item.alarmEnabled;
      if (listFilter === 'conflicts') {
        return (selectedConflictInfo.map[item.id] || []).some(
          (c) => c.kind === 'exact' || c.kind === 'overlap',
        );
      }
      return true;
    });
  }, [selectedItems, searchQuery, listFilter, selectedConflictInfo.map]);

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
  const examDaysLeft = useMemo(
    () => getExamDaysRemaining(examMeta.startDate, now),
    [examMeta.startDate, now],
  );

  const clock = formatClock(now, settings.use24Hour);
  const dateLabel = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  const isViewingToday = selectedDay === todayDay;

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-clip bg-white text-slate-900">
      {/* Compact Sticky Top Bar */}
      <header className="sticky top-0 z-30 w-full border-b border-slate-100 bg-white/95 backdrop-blur-md pt-safe">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:gap-8">
          <button
            type="button"
            onClick={() => {
              setActiveTab('today');
              setSelectedDay(todayDay);
            }}
            className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden whitespace-nowrap rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 lg:flex-none"
          >
            <AppLogo size={32} className="shrink-0 rounded-lg" />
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
      <main className="mx-auto w-full max-w-6xl overflow-x-clip px-4 pb-24 pt-5 sm:px-6 lg:pb-12 lg:pt-8">
        <div className="flex w-full min-w-0 flex-col gap-6 lg:flex-row lg:items-start lg:gap-10">
          {/* Left Rail */}
          <aside className="w-full min-w-0 space-y-4 lg:sticky lg:top-20 lg:w-80 lg:shrink-0">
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

              {activeMode === 'exam' && examDaysLeft !== null && (
                <div className="mt-3 rounded-xl bg-white/15 px-3 py-2 text-xs font-medium text-white">
                  {examDaysLeft > 0
                    ? `${examDaysLeft} ${examDaysLeft === 1 ? 'day' : 'days'} until ${examMeta.title}`
                    : examDaysLeft === 0
                      ? `${examMeta.title} starts today`
                      : `${examMeta.title} started ${Math.abs(examDaysLeft)}d ago`}
                </div>
              )}

              <button
                type="button"
                onClick={() => setFocusState({ open: true, minutes: 25 })}
                className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-white/15 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/25"
              >
                <Timer className="h-4 w-4" />
                Start focus timer
              </button>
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
          <div className="w-full min-w-0 flex-1">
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

                {/* Exam Countdown Bar (only in Exam mode) */}
                {activeMode === 'exam' && (
                  <div className="rounded-2xl border border-blue-200 bg-blue-50/50 px-4 py-3">
                    {!editingExamDate ? (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900">
                            {examMeta.title}
                            {examDaysLeft !== null && (
                              <span className="font-clock ml-2 font-medium text-blue-600">
                                {examDaysLeft > 0
                                  ? `· ${examDaysLeft} ${examDaysLeft === 1 ? 'day' : 'days'} left`
                                  : examDaysLeft === 0
                                    ? '· Starts today'
                                    : '· In progress'}
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-slate-500">
                            {examMeta.startDate
                              ? `Exam start date: ${examMeta.startDate}`
                              : 'Set your exam start date to track the countdown'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingExamDate(true)}
                          className="h-9 shrink-0 whitespace-nowrap rounded-lg bg-white px-3 text-xs font-semibold text-blue-600 border border-blue-200 hover:bg-blue-50"
                        >
                          {examMeta.startDate ? 'Change date' : 'Set date'}
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
                        <div className="flex-1">
                          <label htmlFor="exam-title" className="mb-1 block text-xs font-medium text-slate-600">
                            Exam name
                          </label>
                          <input
                            id="exam-title"
                            type="text"
                            value={examMeta.title}
                            onChange={(e) => setExamMeta((prev) => ({ ...prev, title: e.target.value }))}
                            placeholder="e.g. Final Exams"
                            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                          />
                        </div>
                        <div className="sm:w-44">
                          <label htmlFor="exam-date" className="mb-1 block text-xs font-medium text-slate-600">
                            Start date
                          </label>
                          <input
                            id="exam-date"
                            type="date"
                            value={examMeta.startDate}
                            onChange={(e) => setExamMeta((prev) => ({ ...prev, startDate: e.target.value }))}
                            className="font-clock h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingExamDate(false)}
                          className="h-10 shrink-0 rounded-xl bg-blue-500 px-4 text-xs font-semibold text-white hover:bg-blue-600"
                        >
                          Done
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* 7-Day Selector — fits edge-to-edge on all phones */}
                <div className="grid w-full grid-cols-7 gap-1 sm:gap-1.5">
                  {DAY_META.map((day, idx) => {
                    const active = selectedDay === day.index;
                    const isToday = day.index === todayDay;
                    const count = itemsForDay(items, day.index).length;
                    const clashCount = dayClashCounts[idx];
                    return (
                      <button
                        key={day.index}
                        type="button"
                        onClick={() => setSelectedDay(day.index)}
                        className={`flex min-h-[54px] min-w-0 flex-col items-center justify-center rounded-xl px-1 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 sm:rounded-2xl sm:px-2 ${
                          active
                            ? 'bg-blue-500 text-white'
                            : clashCount > 0
                              ? 'border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100/70'
                              : isToday
                                ? 'bg-blue-50 text-blue-600 hover:bg-blue-100'
                                : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <span className="text-[11px] font-semibold sm:text-xs">{day.short}</span>
                        <span
                          className={`font-clock mt-0.5 flex items-center gap-0.5 text-[11px] ${
                            active ? 'text-blue-100' : clashCount > 0 ? 'font-semibold text-amber-700' : 'text-slate-400'
                          }`}
                        >
                          {count}
                          {clashCount > 0 && (
                            <AlertTriangle className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" aria-label="Has time conflict" />
                          )}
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

                {/* Duplicate / Overlap Conflict Summary Banner */}
                {selectedConflictInfo.taskClashCount > 0 && (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                      <span className="font-medium">
                        {selectedConflictInfo.taskClashCount}{' '}
                        {selectedConflictInfo.taskClashCount === 1 ? 'activity has' : 'activities have'}{' '}
                        duplicate or overlapping times on {DAY_META[selectedDay].full}.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const firstClash = selectedItems.find((i) =>
                          (selectedConflictInfo.map[i.id] || []).some(
                            (c) => c.kind === 'exact' || c.kind === 'overlap',
                          ),
                        );
                        if (firstClash) handleOpenEdit(firstClash);
                      }}
                      className="h-9 shrink-0 whitespace-nowrap rounded-lg bg-amber-600 px-3 text-xs font-semibold text-white hover:bg-amber-700"
                    >
                      Review clash
                    </button>
                  </div>
                )}

                {/* Search & Quick Filter Bar */}
                {selectedItems.length > 0 && (
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search activities..."
                        aria-label="Search activities"
                        className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          aria-label="Clear search"
                          className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
                      {(
                        [
                          { id: 'all', label: 'All' },
                          { id: 'alarms', label: 'Alarms' },
                          {
                            id: 'conflicts',
                            label:
                              selectedConflictInfo.taskClashCount > 0
                                ? `Clashes (${selectedConflictInfo.taskClashCount})`
                                : 'Clashes',
                          },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setListFilter(tab.id)}
                          className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                            listFilter === tab.id
                              ? tab.id === 'conflicts' && selectedConflictInfo.taskClashCount > 0
                                ? 'bg-amber-600 text-white shadow-sm'
                                : 'bg-white text-blue-600 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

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
                ) : filteredItems.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/50 px-6 py-10 text-center">
                    <p className="text-sm font-medium text-slate-700">
                      {listFilter === 'conflicts'
                        ? 'No time clashes on this day.'
                        : 'No activities match your filter.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setListFilter('all');
                      }}
                      className="mt-3 text-xs font-semibold text-blue-600 hover:underline"
                    >
                      Show all activities
                    </button>
                  </div>
                ) : (
                  <ul className="w-full divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                    {filteredItems.map((item) => {
                      const done = isViewingToday && completedSetForMode.has(item.id);
                      const duration = formatDuration(item.startTime, item.endTime);
                      const daysLabel = formatDaysSummary(item.days);
                      const rowConflicts = selectedConflictInfo.map[item.id] || [];
                      const taskClash = rowConflicts.find(
                        (c) => c.kind === 'exact' || c.kind === 'overlap',
                      );
                      const prayerClash = rowConflicts.find((c) => c.kind === 'prayer');

                      return (
                        <li
                          key={item.id}
                          className={`flex w-full min-w-0 items-center gap-1.5 overflow-hidden px-2.5 py-3 transition-colors sm:gap-3 sm:px-5 sm:py-4 ${
                            done
                              ? 'bg-slate-50/70'
                              : taskClash
                                ? 'bg-amber-50/40 hover:bg-amber-50/70'
                                : 'hover:bg-blue-50/30'
                          }`}
                        >
                          {isViewingToday ? (
                            <button
                              type="button"
                              onClick={() => handleToggleComplete(item.id)}
                              aria-label={done ? `Mark ${item.title} incomplete` : `Mark ${item.title} done`}
                              className="flex h-11 w-10 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 sm:w-11"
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
                            <div className="h-11 w-1.5 shrink-0" aria-hidden="true" />
                          )}

                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => handleOpenEdit(item)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleOpenEdit(item);
                              }
                            }}
                            className="flex w-full min-w-0 flex-1 cursor-pointer flex-col gap-0.5 overflow-hidden rounded-lg py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 sm:flex-row sm:items-center sm:gap-5"
                          >
                            <div className="flex shrink-0 flex-wrap items-baseline gap-x-1.5 sm:w-28 sm:flex-col sm:gap-0">
                              <span
                                className={`font-clock text-sm font-semibold sm:text-base ${
                                  done
                                    ? 'text-slate-400'
                                    : taskClash
                                      ? 'text-amber-700'
                                      : 'text-blue-600'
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

                            <div className="w-full min-w-0 flex-1 overflow-hidden">
                              <p
                                className={`break-words text-base font-semibold leading-snug ${
                                  done ? 'text-slate-400 line-through' : 'text-slate-900'
                                }`}
                              >
                                {item.title}
                              </p>
                              <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-500">
                                {daysLabel}
                                {duration ? ` · ${duration}` : ''}
                                {item.alarmEnabled
                                  ? ` · ${getAlarmSoundMeta(item.sound).label}${item.remindBefore > 0 ? ` (${item.remindBefore}m early)` : ''}`
                                  : ' · Silent'}
                              </p>
                              {taskClash && !done && (
                                <p className="mt-0.5 flex min-w-0 items-center gap-1 text-xs font-medium text-amber-700">
                                  <AlertTriangle className="h-3 w-3 shrink-0" />
                                  <span className="min-w-0 break-words">
                                    {taskClash.kind === 'exact'
                                      ? `Same time as "${taskClash.targetTitle}"`
                                      : `Overlaps "${taskClash.targetTitle}"`}
                                  </span>
                                </p>
                              )}
                              {!taskClash && prayerClash && !done && (
                                <p className="mt-0.5 flex min-w-0 items-center gap-1 text-xs font-medium text-blue-600">
                                  <AlertTriangle className="h-3 w-3 shrink-0" />
                                  <span className="min-w-0 break-words">
                                    Overlaps {prayerClash.targetTitle} (
                                    {formatTime(prayerClash.targetStartTime, settings.use24Hour)})
                                  </span>
                                </p>
                              )}
                              {item.notes && !done && !taskClash && (
                                <p className="mt-0.5 break-words text-xs text-slate-400">{item.notes}</p>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleToggleAlarm(item.id)}
                            aria-label={item.alarmEnabled ? `Mute alarm for ${item.title}` : `Enable alarm for ${item.title}`}
                            className={`flex h-11 w-10 shrink-0 items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 sm:w-11 ${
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
                prayers={prayers}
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
                activeItems={items}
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
                examMeta={examMeta}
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
                  if (payload.examMeta) setExamMeta(payload.examMeta);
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

      {/* Action / Undo Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 left-4 right-4 z-50 mx-auto flex max-w-sm items-center justify-between gap-3 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg lg:bottom-6 lg:left-auto lg:right-6 lg:mx-0"
        >
          <span className="truncate">{toast.message}</span>
          {toast.undoItem && (
            <button
              type="button"
              onClick={handleUndoDelete}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-blue-500 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-400"
            >
              <Undo2 className="h-3 w-3" />
              Undo
            </button>
          )}
        </div>
      )}

      {/* Add / Edit Activity Modal */}
      <ItemModal
        isOpen={modalOpen}
        initialItem={editingItem}
        existingItems={items}
        prayers={prayers}
        use24Hour={settings.use24Hour}
        defaultDay={modalDefaultDay}
        defaultSound={settings.defaultSound}
        alarmVolume={settings.alarmVolume}
        activeMode={activeMode}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveItem}
        onDelete={handleDeleteItem}
        onDuplicate={handleDuplicateItem}
        onStartFocus={(item) => {
          const mins = getDurationMinutes(item.startTime, item.endTime);
          setFocusState({
            open: true,
            title: item.title,
            minutes: mins >= 5 && mins <= 180 ? mins : 25,
          });
        }}
      />

      {/* Focus / Study Session Timer */}
      <FocusTimerModal
        isOpen={focusState.open}
        title={focusState.title}
        initialMinutes={focusState.minutes}
        alarmSound={settings.defaultSound}
        alarmVolume={settings.alarmVolume}
        onClose={() => setFocusState({ open: false })}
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
