import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  Check,
  ClipboardCopy,
  ClipboardPaste,
  Download,
  Square,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  ALARM_SOUNDS,
  type AlarmSound,
  type AppSettings,
  type ExamMeta,
  type PrayerTimeItem,
  type ScheduleItem,
  type ScheduleMode,
} from '../types';
import { playSoundPreview, stopPreview, unlockAudio } from '../utils/audio';
import { isNativeApp, type PermissionState } from '../utils/notifications';
import { getDateKey } from '../utils/schedule';
import { exportFullBackupJSON, parseFullBackupJSON } from '../utils/storage';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  activeMode: ScheduleMode;
  dailyItems: ScheduleItem[];
  examItems: ScheduleItem[];
  examMeta: ExamMeta;
  prayers: PrayerTimeItem[];
  settings: AppSettings;
  completedMap: Record<string, string[]>;
  prayedMap: Record<string, string[]>;
  permission: PermissionState;
  onRequestPermission: () => Promise<void>;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onTestAlarm: () => void;
  onTestNotification: () => Promise<boolean>;
  onImportFullData: (payload: {
    activeMode?: ScheduleMode;
    dailyItems?: ScheduleItem[];
    examItems?: ScheduleItem[];
    examMeta?: ExamMeta;
    prayers?: PrayerTimeItem[];
    settings?: Partial<AppSettings>;
    completedMap?: Record<string, string[]>;
    prayedMap?: Record<string, string[]>;
  }) => void;
  onClearMode: (mode: ScheduleMode) => void;
  onRestoreSamples: (mode: ScheduleMode) => void;
}

export function SettingsView({
  activeMode,
  dailyItems,
  examItems,
  examMeta,
  prayers,
  settings,
  completedMap,
  prayedMap,
  permission,
  onRequestPermission,
  onUpdateSettings,
  onTestAlarm,
  onTestNotification,
  onImportFullData,
  onClearMode,
  onRestoreSamples,
}: SettingsViewProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [feedback, setFeedback] = useState('');
  const [confirmClear, setConfirmClear] = useState<ScheduleMode | null>(null);
  const [playingId, setPlayingId] = useState<AlarmSound | null>(null);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const native = isNativeApp();

  useEffect(() => {
    return () => stopPreview();
  }, []);

  const flash = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(''), 4000);
  };

  const handlePreviewTone = (sound: AlarmSound) => {
    unlockAudio();
    if (playingId === sound) {
      stopPreview();
      setPlayingId(null);
      return;
    }
    setPlayingId(sound);
    playSoundPreview(sound, settings.alarmVolume, 8000, () => {
      setPlayingId((curr) => (curr === sound ? null : curr));
    });
  };

  const handleTestNotification = async () => {
    unlockAudio();
    if (permission !== 'granted') {
      await onRequestPermission();
    }
    const ok = await onTestNotification();
    flash(ok ? 'Test notification sent.' : 'Allow notifications in your browser or phone settings.');
  };

  const buildBackupString = () =>
    exportFullBackupJSON({
      activeMode,
      dailyItems,
      examItems,
      examMeta,
      prayers,
      settings,
      completedMap,
      prayedMap,
    });

  const handleExportFile = () => {
    const content = buildBackupString();
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ITS-MAIPAINT-BACKUP-${getDateKey(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onUpdateSettings({ lastBackupAt: new Date().toISOString() });
    flash('Full backup saved (Daily, Exam, Prayers & Settings).');
  };

  const handleCopyBackup = async () => {
    try {
      const content = buildBackupString();
      await navigator.clipboard.writeText(content);
      onUpdateSettings({ lastBackupAt: new Date().toISOString() });
      flash('Full backup code copied! Paste it in Notes or WhatsApp to keep it safe.');
    } catch {
      flash('Could not copy automatically — use Download backup file instead.');
    }
  };

  const applyParsedBackup = (raw: string) => {
    const parsed = parseFullBackupJSON(raw);
    if (!parsed) {
      flash('Could not read that backup. Make sure it is a valid MAIPAINT backup.');
      return false;
    }
    onImportFullData(parsed);
    const parts: string[] = [];
    if (parsed.dailyItems) parts.push(`${parsed.dailyItems.length} daily`);
    if (parsed.examItems) parts.push(`${parsed.examItems.length} exam`);
    if (parsed.prayers) parts.push(`${parsed.prayers.length} prayers`);
    flash(`Restored ${parts.join(', ')} successfully.`);
    return true;
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      applyParsedBackup(String(reader.result || ''));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleRestorePasted = () => {
    if (!pasteText.trim()) return;
    if (applyParsedBackup(pasteText.trim())) {
      setPasteText('');
      setShowPasteBox(false);
    }
  };

  const permissionLabel =
    permission === 'granted'
      ? 'Allowed'
      : permission === 'denied'
        ? 'Blocked'
        : permission === 'unsupported'
          ? 'Not supported here'
          : 'Not enabled yet';

  const lastBackupText = settings.lastBackupAt
    ? `Last saved: ${new Date(settings.lastBackupAt).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })}`
    : 'No backup saved yet';

  return (
    <section aria-label="Alarms and backup" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Alarms & backup
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Loud 1-minute ringtones, reliable alerts, and full data backup.
          </p>
        </div>
        <PWAInstallButton compact />
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-blue-600"
        >
          {feedback}
        </div>
      )}

      {/* Full Backup & Restore (ALL DATA) */}
      <div className="space-y-4 rounded-2xl border border-blue-200 bg-blue-50/40 p-5">
        <div>
          <h2 className="text-base font-bold text-slate-900">Full backup & restore</h2>
          <p className="mt-0.5 text-xs text-slate-600">
            {dailyItems.length} daily · {examItems.length} exam · {prayers.length} prayers ·{' '}
            <span className={settings.lastBackupAt ? 'font-medium text-blue-600' : 'text-slate-500'}>
              {lastBackupText}
            </span>
          </p>
          <p className="mt-1.5 text-sm text-slate-600">
            Save everything in one file so even if your phone changes or resets, you can restore your
            entire Daily timetable, Exam timetable, Prayer times, and settings in seconds.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={handleExportFile}
            className="flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-blue-500 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-600"
          >
            <Download className="h-4 w-4" />
            Download full backup
          </button>

          <button
            type="button"
            onClick={handleCopyBackup}
            className="flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-blue-200 bg-white px-4 text-sm font-semibold text-blue-600 transition-colors hover:bg-blue-50"
          >
            <ClipboardCopy className="h-4 w-4" />
            Copy backup code
          </button>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50"
          >
            <Upload className="h-4 w-4 text-blue-600" />
            Restore from file
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={handleImportFile}
          />

          <button
            type="button"
            onClick={() => setShowPasteBox((v) => !v)}
            className="flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50"
          >
            <ClipboardPaste className="h-4 w-4 text-blue-600" />
            Paste backup code
          </button>
        </div>

        {showPasteBox && (
          <div className="space-y-2.5 border-t border-blue-200/70 pt-3">
            <textarea
              rows={4}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="Paste your saved backup JSON code here..."
              className="font-clock w-full rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowPasteBox(false);
                  setPasteText('');
                }}
                className="h-10 rounded-xl px-4 text-xs font-medium text-slate-600 hover:bg-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleRestorePasted}
                className="h-10 rounded-xl bg-blue-500 px-4 text-xs font-semibold text-white hover:bg-blue-600"
              >
                Restore all data
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Notifications & Instant Test */}
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-bold text-slate-900">Original notifications</h2>
            <p className="mt-0.5 text-sm text-slate-500">
              {native ? 'Android alarm notifications' : 'Browser & home screen alerts'} ·{' '}
              <span className={permission === 'granted' ? 'font-medium text-blue-600' : ''}>
                {permissionLabel}
              </span>
            </p>
          </div>
          {permission !== 'granted' && permission !== 'unsupported' && (
            <button
              type="button"
              onClick={onRequestPermission}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-blue-500 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-600"
            >
              <Bell className="h-4 w-4" />
              Enable alerts
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-4 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              stopPreview();
              setPlayingId(null);
              onTestAlarm();
            }}
            className="flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-blue-50 px-4 text-sm font-semibold text-blue-600 transition-colors hover:bg-blue-100"
          >
            <BellRing className="h-4 w-4" />
            Test 1-min alarm
          </button>
          <button
            type="button"
            onClick={handleTestNotification}
            className="flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50"
          >
            <Bell className="h-4 w-4 text-blue-600" />
            Test notification
          </button>
        </div>
      </div>

      {/* 1-Minute Loud Ringtones Picker */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">1-minute alarm ringtones</h2>
            <p className="text-xs text-slate-500">For Daily & Exam timetable alarms</p>
          </div>
          <span className="font-clock text-xs font-medium text-blue-600">60 sec each</span>
        </div>

        <ul className="divide-y divide-slate-100">
          {ALARM_SOUNDS.map((meta) => {
            const selected = settings.defaultSound === meta.id;
            const playing = playingId === meta.id;
            return (
              <li key={meta.id} className="flex w-full min-w-0 items-center gap-2 overflow-hidden py-2.5">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onUpdateSettings({ defaultSound: meta.id })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onUpdateSettings({ defaultSound: meta.id });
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
                      {meta.label}
                    </p>
                    <p className="break-words text-xs text-slate-500">{meta.description}</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handlePreviewTone(meta.id)}
                  aria-label={playing ? `Stop ${meta.label}` : `Play ${meta.label}`}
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

        <div className="mt-4 border-t border-slate-100 pt-4">
          <div className="mb-2 flex items-center justify-between text-sm">
            <label htmlFor="alarm-volume" className="font-semibold text-slate-900">
              Alarm & Azan loudness
            </label>
            <span className="font-clock text-xs font-semibold text-blue-600">
              {Math.round(settings.alarmVolume * 100)}%
            </span>
          </div>
          <input
            id="alarm-volume"
            type="range"
            min="0.5"
            max="1"
            step="0.05"
            value={settings.alarmVolume}
            onChange={(e) => onUpdateSettings({ alarmVolume: Number(e.target.value) })}
            className="h-2 w-full cursor-pointer accent-blue-500"
          />
        </div>
      </div>

      {/* Alarm Behavior & Clock */}
      <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white px-5">
        <div className="flex items-center justify-between gap-4 py-4">
          <div>
            <p className="text-sm font-semibold text-slate-900">Repeat if missed</p>
            <p className="text-xs text-slate-500">
              Rings again 2 minutes later if you don't stop it
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.autoRepeatMissed}
            onClick={() => onUpdateSettings({ autoRepeatMissed: !settings.autoRepeatMissed })}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
              settings.autoRepeatMissed ? 'bg-blue-500' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                settings.autoRepeatMissed ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 py-4">
          <div>
            <p className="text-sm font-semibold text-slate-900">Strong vibration</p>
            <p className="text-xs text-slate-500">Vibrate in repeated urgent bursts while ringing</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.vibrationEnabled}
            onClick={() => onUpdateSettings({ vibrationEnabled: !settings.vibrationEnabled })}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
              settings.vibrationEnabled ? 'bg-blue-500' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                settings.vibrationEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 py-4">
          <div>
            <p className="text-sm font-semibold text-slate-900">24-hour clock format</p>
            <p className="text-xs text-slate-500">Show 14:30 instead of 2:30 PM</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.use24Hour}
            onClick={() => onUpdateSettings({ use24Hour: !settings.use24Hour })}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
              settings.use24Hour ? 'bg-blue-500' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                settings.use24Hour ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Clear / Reset Timetables */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-bold text-slate-900">Manage schedules</h2>
        <div className="flex flex-wrap items-center gap-3">
          {dailyItems.length === 0 && (
            <button
              type="button"
              onClick={() => {
                onRestoreSamples('daily');
                flash('Daily starter schedule restored.');
              }}
              className="h-10 rounded-xl bg-blue-50 px-3.5 text-xs font-semibold text-blue-600 hover:bg-blue-100"
            >
              Load daily samples
            </button>
          )}
          {examItems.length === 0 && (
            <button
              type="button"
              onClick={() => {
                onRestoreSamples('exam');
                flash('Exam starter schedule restored.');
              }}
              className="h-10 rounded-xl bg-blue-50 px-3.5 text-xs font-semibold text-blue-600 hover:bg-blue-100"
            >
              Load exam samples
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-4 border-t border-slate-100 pt-3">
          {(['daily', 'exam'] as ScheduleMode[]).map((mode) => {
            const count = mode === 'daily' ? dailyItems.length : examItems.length;
            const label = mode === 'daily' ? 'Daily timetable' : 'Exam timetable';
            return confirmClear === mode ? (
              <div key={mode} className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-700">
                  Clear all {count} {label.toLowerCase()} tasks?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClearMode(mode);
                    setConfirmClear(null);
                    flash(`${label} cleared.`);
                  }}
                  className="h-9 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  Yes, clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(null)}
                  className="h-9 rounded-lg bg-slate-100 px-3 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                key={mode}
                type="button"
                disabled={count === 0}
                onClick={() => setConfirmClear(mode)}
                className="inline-flex h-10 items-center gap-1.5 text-xs font-medium text-rose-600 hover:text-rose-700 disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear {label} ({count})
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
