import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  Check,
  Download,
  Square,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { ALARM_SOUNDS, type AlarmSound, type AppSettings, type ScheduleItem } from '../types';
import { playSoundPreview, stopPreview, unlockAudio } from '../utils/audio';
import { isNativeApp, type PermissionState } from '../utils/notifications';
import { exportBackupJSON, parseBackupJSON } from '../utils/storage';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  items: ScheduleItem[];
  settings: AppSettings;
  permission: PermissionState;
  onRequestPermission: () => Promise<void>;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onTestAlarm: () => void;
  onTestNotification: () => Promise<boolean>;
  onImportData: (items: ScheduleItem[], settings?: Partial<AppSettings>) => void;
  onClearAll: () => void;
  onRestoreSamples: () => void;
}

export function SettingsView({
  items,
  settings,
  permission,
  onRequestPermission,
  onUpdateSettings,
  onTestAlarm,
  onTestNotification,
  onImportData,
  onClearAll,
  onRestoreSamples,
}: SettingsViewProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [feedback, setFeedback] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [playingId, setPlayingId] = useState<AlarmSound | null>(null);
  const native = isNativeApp();

  useEffect(() => {
    return () => stopPreview();
  }, []);

  const flash = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(''), 3500);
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

  const handleExport = () => {
    const content = exportBackupJSON(items, settings);
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'its-maipaint-planner-backup.json';
    a.click();
    URL.revokeObjectURL(url);
    flash('Timetable backup downloaded.');
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseBackupJSON(String(reader.result || ''));
      if (!parsed) {
        flash('Could not read that backup file.');
        return;
      }
      onImportData(parsed.items, parsed.settings);
      flash(`Imported ${parsed.items.length} timetable activities.`);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const permissionLabel =
    permission === 'granted'
      ? 'Allowed'
      : permission === 'denied'
        ? 'Blocked'
        : permission === 'unsupported'
          ? 'Not supported here'
          : 'Not enabled yet';

  return (
    <section aria-label="Alarms and settings" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Alarms & sounds
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Loud 1-minute ringtones, reliable alerts, and device backup.
          </p>
        </div>
        <PWAInstallButton compact />
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-blue-800"
        >
          {feedback}
        </div>
      )}

      {/* Notifications & Instant Test */}
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-bold text-slate-900">Original notifications</h2>
            <p className="mt-0.5 text-sm text-slate-500">
              {native ? 'Android alarm notifications' : 'Browser & home screen alerts'} ·{' '}
              <span className={permission === 'granted' ? 'font-medium text-blue-700' : ''}>
                {permissionLabel}
              </span>
            </p>
          </div>
          {permission !== 'granted' && permission !== 'unsupported' && (
            <button
              type="button"
              onClick={onRequestPermission}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800"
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
            className="flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800"
          >
            <BellRing className="h-4 w-4" />
            Test 1-min alarm
          </button>
          <button
            type="button"
            onClick={handleTestNotification}
            className="flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50"
          >
            <Bell className="h-4 w-4 text-blue-700" />
            Test notification
          </button>
        </div>
      </div>

      {/* 1-Minute Loud Ringtones Picker */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">1-minute alarm ringtones</h2>
            <p className="text-xs text-slate-500">Tap any ringtone to set it as default</p>
          </div>
          <span className="font-clock text-xs font-medium text-blue-700">60 sec each</span>
        </div>

        <ul className="divide-y divide-slate-100">
          {ALARM_SOUNDS.map((meta) => {
            const selected = settings.defaultSound === meta.id;
            const playing = playingId === meta.id;
            return (
              <li key={meta.id} className="flex items-center gap-2 py-2.5">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ defaultSound: meta.id })}
                  className="flex min-h-[48px] min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-1 text-left transition-colors hover:bg-blue-50/50"
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                      selected
                        ? 'border-blue-700 bg-blue-700 text-white'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {selected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`truncate text-sm font-semibold ${
                        selected ? 'text-blue-800' : 'text-slate-900'
                      }`}
                    >
                      {meta.label}
                    </p>
                    <p className="truncate text-xs text-slate-500">{meta.description}</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handlePreviewTone(meta.id)}
                  aria-label={playing ? `Stop ${meta.label}` : `Play ${meta.label}`}
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors ${
                    playing
                      ? 'bg-blue-700 text-white'
                      : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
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

        {/* Alarm Volume */}
        <div className="mt-4 border-t border-slate-100 pt-4">
          <div className="mb-2 flex items-center justify-between text-sm">
            <label htmlFor="alarm-volume" className="font-semibold text-slate-900">
              Alarm loudness
            </label>
            <span className="font-clock text-xs font-semibold text-blue-700">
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
            className="h-2 w-full cursor-pointer accent-blue-700"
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
              settings.autoRepeatMissed ? 'bg-blue-700' : 'bg-slate-300'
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
              settings.vibrationEnabled ? 'bg-blue-700' : 'bg-slate-300'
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
              settings.use24Hour ? 'bg-blue-700' : 'bg-slate-300'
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

      {/* Backup & Reset */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-bold text-slate-900">Your data</h2>
        <p className="text-sm text-slate-500">
          Saved privately on this device. Export a backup anytime before switching phones.
        </p>

        <div className="flex flex-wrap gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50"
          >
            <Download className="h-4 w-4 text-blue-700" />
            Export backup
          </button>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50"
          >
            <Upload className="h-4 w-4 text-blue-700" />
            Import backup
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={handleImportFile}
          />

          {items.length === 0 && (
            <button
              type="button"
              onClick={() => {
                onRestoreSamples();
                flash('Sample routine added.');
              }}
              className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-xl bg-blue-50 px-4 text-sm font-medium text-blue-700 hover:bg-blue-100"
            >
              Load starter schedule
            </button>
          )}
        </div>

        <div className="border-t border-slate-100 pt-3">
          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex h-10 items-center gap-1.5 text-sm font-medium text-rose-600 hover:text-rose-700"
            >
              <Trash2 className="h-4 w-4" />
              Clear all timetable items
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-slate-700">Delete all {items.length} activities?</span>
              <button
                type="button"
                onClick={() => {
                  onClearAll();
                  setConfirmClear(false);
                  flash('Timetable cleared.');
                }}
                className="h-9 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Yes, clear all
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="h-9 rounded-lg bg-slate-100 px-3 text-xs font-medium text-slate-700 hover:bg-slate-200"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
