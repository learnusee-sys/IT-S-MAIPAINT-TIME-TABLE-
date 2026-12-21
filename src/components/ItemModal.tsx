import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Bell, BellOff, Copy, Square, Timer, Trash2, Volume2, X } from 'lucide-react';
import {
  ALARM_SOUNDS,
  ALL_DAYS,
  DAY_META,
  REMINDER_OPTIONS,
  normalizeSound,
  type AlarmSound,
  type DayIndex,
  type PrayerTimeItem,
  type ReminderOffset,
  type ScheduleItem,
} from '../types';
import { playSoundPreview, stopPreview, unlockAudio } from '../utils/audio';
import {
  findNextFreeTime,
  findScheduleConflicts,
  formatDaysSummary,
  formatDuration,
  formatTime,
  generateId,
  getDurationMinutes,
  timeToMinutes,
} from '../utils/schedule';

interface ItemModalProps {
  isOpen: boolean;
  initialItem: ScheduleItem | null;
  existingItems: ScheduleItem[];
  prayers: PrayerTimeItem[];
  use24Hour: boolean;
  defaultDay: DayIndex;
  defaultSound: AlarmSound;
  alarmVolume: number;
  activeMode: 'daily' | 'exam';
  onClose: () => void;
  onSave: (item: ScheduleItem) => void;
  onDelete?: (id: string) => void;
  onDuplicate?: (item: ScheduleItem) => void;
  onStartFocus?: (item: ScheduleItem) => void;
}

export function ItemModal({
  isOpen,
  initialItem,
  existingItems,
  prayers,
  use24Hour,
  defaultDay,
  defaultSound,
  alarmVolume,
  activeMode,
  onClose,
  onSave,
  onDelete,
  onDuplicate,
  onStartFocus,
}: ItemModalProps) {
  const [title, setTitle] = useState('');
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('');
  const [days, setDays] = useState<DayIndex[]>([...ALL_DAYS]);
  const [alarmEnabled, setAlarmEnabled] = useState(true);
  const [remindBefore, setRemindBefore] = useState<ReminderOffset>(5);
  const [sound, setSound] = useState<AlarmSound>(defaultSound);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [previewing, setPreviewing] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      stopPreview();
      setPreviewing(false);
      return;
    }
    if (initialItem) {
      setTitle(initialItem.title);
      setStartTime(initialItem.startTime);
      setEndTime(initialItem.endTime || '');
      setDays(initialItem.days.length ? [...initialItem.days] : [...ALL_DAYS]);
      setAlarmEnabled(initialItem.alarmEnabled);
      setRemindBefore(initialItem.remindBefore);
      setSound(normalizeSound(initialItem.sound));
      setNotes(initialItem.notes || '');
    } else {
      setTitle('');
      const now = new Date();
      const nextHour = (now.getHours() + 1) % 24;
      const defaultStart = `${String(nextHour).padStart(2, '0')}:00`;
      const defaultEnd = `${String((nextHour + 1) % 24).padStart(2, '0')}:00`;
      const defaultDays: DayIndex[] = [...ALL_DAYS];
      const baseHits = findScheduleConflicts(
        { startTime: defaultStart, endTime: defaultEnd, days: defaultDays },
        existingItems,
        prayers,
      );
      if (baseHits.length > 0) {
        const free = findNextFreeTime(defaultStart, 60, defaultDays, existingItems, prayers);
        setStartTime(free ? free.startTime : defaultStart);
        setEndTime(free ? free.endTime : defaultEnd);
      } else {
        setStartTime(defaultStart);
        setEndTime(defaultEnd);
      }
      setDays(defaultDays);
      setAlarmEnabled(true);
      setRemindBefore(5);
      setSound(normalizeSound(defaultSound));
      setNotes('');
    }
    setError('');
  }, [isOpen, initialItem, defaultDay, defaultSound]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopPreview();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const conflicts = useMemo(() => {
    if (!isOpen || !startTime) return [];
    return findScheduleConflicts(
      { startTime, endTime, days },
      existingItems,
      prayers,
      initialItem?.id,
    );
  }, [isOpen, startTime, endTime, days, existingItems, prayers, initialItem?.id]);

  const taskConflicts = conflicts.filter((c) => c.kind === 'exact' || c.kind === 'overlap');

  const nextFree = useMemo(() => {
    if (!isOpen || conflicts.length === 0) return null;
    const dur = getDurationMinutes(startTime, endTime);
    return findNextFreeTime(startTime, dur, days, existingItems, prayers, initialItem?.id);
  }, [isOpen, conflicts.length, startTime, endTime, days, existingItems, prayers, initialItem?.id]);

  if (!isOpen) return null;

  const toggleDay = (day: DayIndex) => {
    setDays((prev) => {
      if (prev.includes(day)) {
        if (prev.length === 1) return prev;
        return prev.filter((d) => d !== day);
      }
      return [...prev, day].sort((a, b) => a - b);
    });
  };

  const setPresetDays = (preset: 'everyday' | 'weekdays' | 'weekends') => {
    if (preset === 'everyday') setDays([...ALL_DAYS]);
    else if (preset === 'weekdays') setDays([1, 2, 3, 4, 5]);
    else setDays([0, 6]);
  };

  const isEveryday = days.length === 7;
  const isWeekdays =
    days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d as DayIndex));
  const isWeekends = days.length === 2 && days.includes(0) && days.includes(6);

  const handleClose = () => {
    stopPreview();
    setPreviewing(false);
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError('Please enter what you plan to do.');
      return;
    }
    if (!startTime) {
      setError('Please choose a start time.');
      return;
    }
    stopPreview();
    unlockAudio();
    onSave({
      id: initialItem ? initialItem.id : generateId(),
      title: trimmed,
      startTime,
      endTime,
      days: days.length > 0 ? days : [...ALL_DAYS],
      alarmEnabled,
      remindBefore,
      sound,
      notes: notes.trim(),
      createdAt: initialItem ? initialItem.createdAt : Date.now(),
    });
    onClose();
  };

  const handleTogglePreview = () => {
    unlockAudio();
    if (previewing) {
      stopPreview();
      setPreviewing(false);
    } else {
      setPreviewing(true);
      playSoundPreview(sound, alarmVolume, 6000, () => setPreviewing(false));
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="item-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-w-lg sm:rounded-2xl">
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <span className="h-1.5 w-10 rounded-full bg-slate-200" />
        </div>

        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 sm:px-6 sm:py-4">
          <h2 id="item-modal-title" className="text-lg font-bold text-slate-900">
            {initialItem
              ? `Edit ${activeMode === 'exam' ? 'exam' : 'daily'} activity`
              : `New ${activeMode === 'exam' ? 'exam' : 'daily'} activity`}
          </h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          id="schedule-item-form"
          onSubmit={handleSubmit}
          className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6"
        >
          <div>
            <label htmlFor="task-title" className="mb-1.5 block text-sm font-medium text-slate-700">
              Activity name
            </label>
            <input
              id="task-title"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError('');
              }}
              placeholder={
                activeMode === 'exam'
                  ? 'e.g. Math revision, Physics exam hall'
                  : 'e.g. Morning workout, Painting, Meeting'
              }
              className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              autoFocus
            />
            {error && <p className="mt-1.5 text-sm text-rose-600">{error}</p>}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="start-time" className="mb-1.5 block text-sm font-medium text-slate-700">
                Start time
              </label>
              <input
                id="start-time"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                required
                className={`font-clock h-12 w-full rounded-xl border bg-white px-3.5 text-base font-medium text-slate-900 focus:outline-none focus:ring-2 ${
                  taskConflicts.length > 0
                    ? 'border-amber-400 focus:border-amber-500 focus:ring-amber-100'
                    : 'border-slate-200 focus:border-blue-500 focus:ring-blue-100'
                }`}
              />
            </div>
            <div>
              <label htmlFor="end-time" className="mb-1.5 block text-sm font-medium text-slate-700">
                End time <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input
                id="end-time"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className={`font-clock h-12 w-full rounded-xl border bg-white px-3.5 text-base font-medium text-slate-900 focus:outline-none focus:ring-2 ${
                  taskConflicts.length > 0
                    ? 'border-amber-400 focus:border-amber-500 focus:ring-amber-100'
                    : 'border-slate-200 focus:border-blue-500 focus:ring-blue-100'
                }`}
              />
            </div>
          </div>

          {startTime && endTime && (
            <div className="-mt-2 flex items-center justify-between text-xs text-slate-500">
              <span>
                {formatDuration(startTime, endTime)
                  ? timeToMinutes(endTime) < timeToMinutes(startTime)
                    ? `Overnight duration: ${formatDuration(startTime, endTime)}`
                    : `Duration: ${formatDuration(startTime, endTime)}`
                  : 'End time matches start time'}
              </span>
              <button
                type="button"
                onClick={() => setEndTime('')}
                className="font-medium text-blue-600 hover:underline"
              >
                Clear end time
              </button>
            </div>
          )}

          {conflicts.length > 0 && (
            <div
              role="alert"
              className={`rounded-2xl border p-3.5 text-sm ${
                taskConflicts.length > 0
                  ? 'border-amber-300 bg-amber-50 text-amber-950'
                  : 'border-blue-200 bg-blue-50 text-blue-950'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    taskConflicts.length > 0 ? 'text-amber-600' : 'text-blue-600'
                  }`}
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-semibold">
                    {taskConflicts.some((c) => c.kind === 'exact')
                      ? 'Same time already scheduled'
                      : taskConflicts.length > 0
                        ? 'Time overlaps another activity'
                        : 'Overlaps a prayer time'}
                  </p>
                  <ul className="space-y-0.5 text-xs opacity-90">
                    {conflicts.slice(0, 3).map((c) => (
                      <li key={`${c.kind}-${c.targetId}`}>
                        {c.kind === 'prayer' ? (
                          <>
                            Clashes with <strong>{c.targetTitle}</strong> at{' '}
                            <span className="font-clock">{formatTime(c.targetStartTime, use24Hour)}</span>
                          </>
                        ) : (
                          <>
                            {c.kind === 'exact' ? 'Same time as' : 'Overlaps'}{' '}
                            <strong>{c.targetTitle}</strong> (
                            <span className="font-clock">
                              {formatTime(c.targetStartTime, use24Hour)}
                              {c.targetEndTime ? `–${formatTime(c.targetEndTime, use24Hour)}` : ''}
                            </span>
                            {' · '}
                            {formatDaysSummary(c.sharedDays)})
                          </>
                        )}
                      </li>
                    ))}
                    {conflicts.length > 3 && (
                      <li>+{conflicts.length - 3} more conflicting slot(s)</li>
                    )}
                  </ul>

                  {nextFree && (
                    <button
                      type="button"
                      onClick={() => {
                        setStartTime(nextFree.startTime);
                        setEndTime(nextFree.endTime);
                      }}
                      className={`mt-2 inline-flex h-8 items-center whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-colors ${
                        taskConflicts.length > 0
                          ? 'bg-amber-600 text-white hover:bg-amber-700'
                          : 'bg-blue-500 text-white hover:bg-blue-600'
                      }`}
                    >
                      Use free slot: {formatTime(nextFree.startTime, use24Hour)}
                      {nextFree.endTime ? `–${formatTime(nextFree.endTime, use24Hour)}` : ''}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-slate-700">Repeat days</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPresetDays('everyday')}
                  className={`whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                    isEveryday ? 'bg-blue-50 text-blue-600' : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  Every day
                </button>
                <button
                  type="button"
                  onClick={() => setPresetDays('weekdays')}
                  className={`whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                    isWeekdays ? 'bg-blue-50 text-blue-600' : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  Mon–Fri
                </button>
                <button
                  type="button"
                  onClick={() => setPresetDays('weekends')}
                  className={`whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                    isWeekends ? 'bg-blue-50 text-blue-600' : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  Sat–Sun
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {DAY_META.map((day) => {
                const active = days.includes(day.index);
                return (
                  <button
                    key={day.index}
                    type="button"
                    onClick={() => toggleDay(day.index)}
                    aria-pressed={active}
                    aria-label={day.full}
                    className={`flex h-11 flex-col items-center justify-center rounded-xl text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                      active
                        ? 'bg-blue-500 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {day.short}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-4 rounded-2xl bg-slate-50 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                    alarmEnabled ? 'bg-blue-500 text-white' : 'bg-white text-slate-400'
                  }`}
                >
                  {alarmEnabled ? <Bell className="h-5 w-5" /> : <BellOff className="h-5 w-5" />}
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">Loud 1-minute alarm</p>
                  <p className="text-xs text-slate-500">
                    {alarmEnabled ? 'Rings continuously until you stop it' : 'Muted — timetable only'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={alarmEnabled}
                onClick={() => setAlarmEnabled((v) => !v)}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 ${
                  alarmEnabled ? 'bg-blue-500' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    alarmEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {alarmEnabled && (
              <div className="grid grid-cols-1 gap-3 border-t border-slate-200/70 pt-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="remind-offset" className="mb-1 block text-xs font-medium text-slate-600">
                    Notification timing
                  </label>
                  <select
                    id="remind-offset"
                    value={remindBefore}
                    onChange={(e) => setRemindBefore(Number(e.target.value) as ReminderOffset)}
                    className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                  >
                    {REMINDER_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="alarm-sound" className="mb-1 block text-xs font-medium text-slate-600">
                    1-minute ringtone
                  </label>
                  <div className="flex items-center gap-1.5">
                    <select
                      id="alarm-sound"
                      value={sound}
                      onChange={(e) => {
                        stopPreview();
                        setPreviewing(false);
                        setSound(e.target.value as AlarmSound);
                      }}
                      className="h-11 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                    >
                      {ALARM_SOUNDS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label} (1m)
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleTogglePreview}
                      aria-label={previewing ? 'Stop preview' : 'Preview alarm tone'}
                      title={previewing ? 'Stop' : 'Play preview'}
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                        previewing
                          ? 'border-blue-500 bg-blue-500 text-white'
                          : 'border-slate-200 bg-white text-blue-600 hover:bg-blue-50'
                      }`}
                    >
                      {previewing ? <Square className="h-3.5 w-3.5 fill-current" /> : <Volume2 className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="task-notes" className="mb-1.5 block text-sm font-medium text-slate-700">
              Notes <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea
              id="task-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Short reminder or details..."
              className="w-full resize-none rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-white px-4 py-3.5 pb-safe sm:px-6 sm:py-4">
          {initialItem ? (
            <div className="flex items-center gap-1">
              {onDelete && (
                <button
                  type="button"
                  onClick={() => {
                    stopPreview();
                    onDelete(initialItem.id);
                    onClose();
                  }}
                  aria-label="Delete task"
                  title="Delete"
                  className="inline-flex h-11 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 text-sm font-medium text-rose-600 transition-colors hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                >
                  <Trash2 className="h-4 w-4" />
                  <span className="hidden sm:inline">Delete</span>
                </button>
              )}
              {onDuplicate && (
                <button
                  type="button"
                  onClick={() => {
                    stopPreview();
                    onDuplicate({
                      ...initialItem,
                      title: title.trim() || initialItem.title,
                      startTime,
                      endTime,
                      days: days.length > 0 ? days : [...ALL_DAYS],
                      alarmEnabled,
                      remindBefore,
                      sound,
                      notes: notes.trim(),
                    });
                    onClose();
                  }}
                  aria-label="Duplicate task"
                  title="Duplicate to free slot"
                  className="inline-flex h-11 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  <Copy className="h-4 w-4" />
                  <span className="hidden sm:inline">Copy</span>
                </button>
              )}
              {onStartFocus && (
                <button
                  type="button"
                  onClick={() => {
                    stopPreview();
                    onStartFocus(initialItem);
                    onClose();
                  }}
                  aria-label="Start focus timer"
                  title="Focus timer"
                  className="inline-flex h-11 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 text-sm font-medium text-blue-600 transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  <Timer className="h-4 w-4" />
                  <span className="hidden sm:inline">Focus</span>
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={handleClose}
              className="h-11 whitespace-nowrap rounded-xl px-4 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100"
            >
              Cancel
            </button>
          )}

          <button
            type="submit"
            form="schedule-item-form"
            className={`h-11 flex-1 whitespace-nowrap rounded-xl px-5 text-sm font-semibold text-white transition-colors active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 sm:flex-none ${
              taskConflicts.length > 0
                ? 'bg-amber-600 hover:bg-amber-700 focus-visible:ring-amber-500'
                : 'bg-blue-500 hover:bg-blue-600 focus-visible:ring-blue-400'
            }`}
          >
            {taskConflicts.length > 0
              ? 'Save anyway'
              : initialItem
                ? 'Save changes'
                : 'Add to timetable'}
          </button>
        </div>
      </div>
    </div>
  );
}
