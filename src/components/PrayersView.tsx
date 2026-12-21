import { useEffect, useState } from 'react';
import { AlertTriangle, Bell, BellOff, Check, Square, Volume2, X } from 'lucide-react';
import {
  AZAN_RECITERS,
  REMINDER_OPTIONS,
  getAzanReciterMeta,
  type AzanReciter,
  type PrayerId,
  type PrayerTimeItem,
  type ReminderOffset,
  type ScheduleItem,
} from '../types';
import { playSoundPreview, stopPreview, unlockAudio } from '../utils/audio';
import { formatTime, timeToMinutes } from '../utils/schedule';

interface PrayersViewProps {
  prayers: PrayerTimeItem[];
  activeItems: ScheduleItem[];
  prayedToday: Set<string>;
  defaultReciter: AzanReciter;
  use24Hour: boolean;
  alarmVolume: number;
  onUpdatePrayer: (id: PrayerId, patch: Partial<PrayerTimeItem>) => void;
  onTogglePrayed: (id: PrayerId) => void;
  onSetDefaultReciter: (reciter: AzanReciter, applyToAll: boolean) => void;
  onTestAzan: (reciter: AzanReciter) => void;
}

export function PrayersView({
  prayers,
  activeItems,
  prayedToday,
  defaultReciter,
  use24Hour,
  alarmVolume,
  onUpdatePrayer,
  onTogglePrayed,
  onSetDefaultReciter,
  onTestAzan,
}: PrayersViewProps) {
  const [editing, setEditing] = useState<PrayerTimeItem | null>(null);
  const [editTime, setEditTime] = useState('05:25');
  const [editEnabled, setEditEnabled] = useState(true);
  const [editRemind, setEditRemind] = useState<ReminderOffset>(0);
  const [editReciter, setEditReciter] = useState<AzanReciter>(defaultReciter);
  const [editNotes, setEditNotes] = useState('');
  const [playingReciter, setPlayingReciter] = useState<AzanReciter | null>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    return () => stopPreview();
  }, []);

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 3000);
  };

  const sortedPrayers = [...prayers].sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));
  const prayedCount = sortedPrayers.filter((p) => prayedToday.has(p.id)).length;
  const progressPct = sortedPrayers.length > 0 ? Math.round((prayedCount / sortedPrayers.length) * 100) : 0;

  const openEdit = (prayer: PrayerTimeItem) => {
    unlockAudio();
    stopPreview();
    setPlayingReciter(null);
    setEditing(prayer);
    setEditTime(prayer.time);
    setEditEnabled(prayer.enabled);
    setEditRemind(prayer.remindBefore);
    setEditReciter(prayer.reciter);
    setEditNotes(prayer.notes);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editTime) return;
    onUpdatePrayer(editing.id, {
      time: editTime,
      enabled: editEnabled,
      remindBefore: editRemind,
      reciter: editReciter,
      notes: editNotes.trim(),
    });
    setEditing(null);
    flash(`${editing.name} time updated.`);
  };

  const handleTogglePreview = (reciter: AzanReciter) => {
    unlockAudio();
    if (playingReciter === reciter) {
      stopPreview();
      setPlayingReciter(null);
      return;
    }
    setPlayingReciter(reciter);
    playSoundPreview(reciter, alarmVolume, 18000, () => {
      setPlayingReciter((curr) => (curr === reciter ? null : curr));
    });
  };

  return (
    <section aria-label="Prayer times and Azan alerts" className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Prayer times
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Always active in both Daily & Exam mode · {prayedCount}/5 prayed today
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            stopPreview();
            setPlayingReciter(null);
            onTestAzan(defaultReciter);
          }}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-blue-200 bg-white px-3.5 text-sm font-semibold text-blue-600 transition-colors hover:bg-blue-50"
        >
          <Volume2 className="h-4 w-4" />
          Test Azan
        </button>
      </div>

      {notice && (
        <div
          role="status"
          className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-blue-600"
        >
          {notice}
        </div>
      )}

      {/* Daily Prayer Progress */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="font-semibold text-slate-900">Daily prayers completed</span>
          <span className="font-clock text-xs font-semibold text-blue-600">
            {prayedCount}/5
          </span>
        </div>
        <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-blue-50">
          <div
            className="h-full origin-left rounded-full bg-blue-500 transition-transform duration-300"
            style={{ transform: `scaleX(${progressPct / 100})` }}
          />
        </div>
      </div>

      {/* Editable 5 Daily Prayers */}
      <ul className="w-full divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {sortedPrayers.map((prayer) => {
          const prayed = prayedToday.has(prayer.id);
          const reciterMeta = getAzanReciterMeta(prayer.reciter);

          return (
            <li
              key={prayer.id}
              className={`flex w-full min-w-0 items-center gap-1.5 overflow-hidden px-2.5 py-3 transition-colors sm:gap-3 sm:px-5 sm:py-4 ${
                prayed ? 'bg-slate-50/70' : 'hover:bg-blue-50/30'
              }`}
            >
              <button
                type="button"
                onClick={() => onTogglePrayed(prayer.id)}
                aria-label={prayed ? `Mark ${prayer.name} not prayed` : `Mark ${prayer.name} prayed`}
                className="flex h-11 w-10 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-blue-50 sm:w-11"
              >
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full border-2 transition-colors ${
                    prayed ? 'border-blue-500 bg-blue-500 text-white' : 'border-slate-300 bg-white'
                  }`}
                >
                  {prayed && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                </span>
              </button>

              <div
                role="button"
                tabIndex={0}
                onClick={() => openEdit(prayer)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openEdit(prayer);
                  }
                }}
                className="flex w-full min-w-0 flex-1 cursor-pointer flex-col gap-0.5 overflow-hidden rounded-lg py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 sm:flex-row sm:items-center sm:gap-5"
              >
                <span
                  className={`font-clock shrink-0 text-sm font-semibold sm:w-24 sm:text-base ${
                    prayed ? 'text-slate-400' : 'text-blue-600'
                  }`}
                >
                  {formatTime(prayer.time, use24Hour)}
                </span>

                <div className="w-full min-w-0 flex-1 overflow-hidden">
                  <p
                    className={`break-words text-base font-semibold leading-snug ${
                      prayed ? 'text-slate-400 line-through' : 'text-slate-900'
                    }`}
                  >
                    {prayer.name}{' '}
                    <span className="ml-1 text-sm font-normal text-slate-400">
                      {prayer.arabicName}
                    </span>
                  </p>
                  <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-500">
                    {prayer.enabled ? `Azan · ${reciterMeta.label}` : 'Alert muted'}
                    {prayer.enabled && prayer.remindBefore > 0
                      ? ` · ${prayer.remindBefore}m early`
                      : ''}
                    {' · Tap to edit'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onUpdatePrayer(prayer.id, { enabled: !prayer.enabled })}
                aria-label={prayer.enabled ? `Mute ${prayer.name} Azan` : `Enable ${prayer.name} Azan`}
                className={`flex h-11 w-10 shrink-0 items-center justify-center rounded-xl transition-colors sm:w-11 ${
                  prayer.enabled
                    ? 'text-blue-600 hover:bg-blue-50'
                    : 'text-slate-300 hover:bg-slate-100 hover:text-slate-500'
                }`}
              >
                {prayer.enabled ? <Bell className="h-5 w-5" /> : <BellOff className="h-5 w-5" />}
              </button>
            </li>
          );
        })}
      </ul>

      {/* 3 Best Azan Reciters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">3 Azan reciters</h2>
            <p className="text-xs text-slate-500">
              Choose your preferred voice — saved offline for all prayers
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onSetDefaultReciter(defaultReciter, true);
              flash(`Set ${getAzanReciterMeta(defaultReciter).label} for all 5 prayers.`);
            }}
            className="whitespace-nowrap rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-600 transition-colors hover:bg-blue-100"
          >
            Apply to all 5
          </button>
        </div>

        <ul className="divide-y divide-slate-100">
          {AZAN_RECITERS.map((reciter) => {
            const selected = defaultReciter === reciter.id;
            const playing = playingReciter === reciter.id;
            return (
              <li key={reciter.id} className="flex w-full min-w-0 items-center gap-2 overflow-hidden py-2.5">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    onSetDefaultReciter(reciter.id, true);
                    flash(`All prayer Azans set to ${reciter.label}.`);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSetDefaultReciter(reciter.id, true);
                      flash(`All prayer Azans set to ${reciter.label}.`);
                    }
                  }}
                  className="flex min-h-[48px] w-full min-w-0 flex-1 cursor-pointer items-center gap-3 overflow-hidden rounded-xl px-2 py-1 text-left transition-colors hover:bg-blue-50/50"
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                      selected
                        ? 'border-blue-500 bg-blue-500 text-white'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {selected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                  </span>
                  <div className="w-full min-w-0 flex-1 overflow-hidden">
                    <p
                      className={`break-words text-sm font-semibold ${
                        selected ? 'text-blue-600' : 'text-slate-900'
                      }`}
                    >
                      {reciter.label}
                    </p>
                    <p className="break-words text-xs text-slate-500">
                      {reciter.origin} · {reciter.description}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleTogglePreview(reciter.id)}
                  aria-label={playing ? `Stop ${reciter.label}` : `Play ${reciter.label}`}
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors ${
                    playing
                      ? 'bg-blue-500 text-white'
                      : 'bg-blue-50 text-blue-600 hover:bg-blue-100'
                  }`}
                >
                  {playing ? (
                    <Square className="h-3.5 w-3.5 fill-current" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Edit Single Prayer Modal / Bottom Sheet */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditing(null);
          }}
        >
          <div className="w-full overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-w-md sm:rounded-2xl">
            <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
              <span className="h-1.5 w-10 rounded-full bg-slate-200" />
            </div>

            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <h2 className="text-lg font-bold text-slate-900">
                Edit {editing.name} ({editing.arabicName})
              </h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label="Close"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4 p-5 pb-safe">
              <div>
                <label htmlFor="prayer-time-input" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Prayer time
                </label>
                <input
                  id="prayer-time-input"
                  type="time"
                  value={editTime}
                  onChange={(e) => setEditTime(e.target.value)}
                  required
                  className="font-clock h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-base font-medium text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
                {(() => {
                  const samePrayer = prayers.find(
                    (p) => p.id !== editing.id && p.time === editTime,
                  );
                  const sameTask = activeItems.find((t) => t.startTime === editTime);
                  if (!samePrayer && !sameTask) return null;
                  return (
                    <div
                      role="alert"
                      className="mt-2 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
                    >
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <span>
                        {samePrayer
                          ? `Same time as ${samePrayer.name} prayer.`
                          : `Matches timetable task "${sameTask?.title}".`}
                      </span>
                    </div>
                  );
                })()}
              </div>

              <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">Play Azan alert</p>
                  <p className="text-xs text-slate-500">Rings with full Azan & notification</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={editEnabled}
                  onClick={() => setEditEnabled((v) => !v)}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                    editEnabled ? 'bg-blue-500' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                      editEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {editEnabled && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="prayer-reciter" className="mb-1 block text-xs font-medium text-slate-600">
                      Azan reciter
                    </label>
                    <select
                      id="prayer-reciter"
                      value={editReciter}
                      onChange={(e) => setEditReciter(e.target.value as AzanReciter)}
                      className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                    >
                      {AZAN_RECITERS.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="prayer-remind" className="mb-1 block text-xs font-medium text-slate-600">
                      Reminder
                    </label>
                    <select
                      id="prayer-remind"
                      value={editRemind}
                      onChange={(e) => setEditRemind(Number(e.target.value) as ReminderOffset)}
                      className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                    >
                      {REMINDER_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="prayer-notes" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Note <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <input
                  id="prayer-notes"
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="e.g. Jumu'ah on Fridays"
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="h-11 rounded-xl px-4 text-sm font-medium text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-11 rounded-xl bg-blue-500 px-6 text-sm font-semibold text-white hover:bg-blue-600"
                >
                  Save time
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
