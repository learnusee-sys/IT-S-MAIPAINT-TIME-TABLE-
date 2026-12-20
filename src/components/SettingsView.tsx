import { useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  Download,
  Smartphone,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { ALARM_SOUNDS, type AlarmSound, type AppSettings, type ScheduleItem } from '../types';
import { playSoundOnce, unlockAudio } from '../utils/audio';
import { isNativeApp, type PermissionState } from '../utils/notifications';
import { exportBackupJSON, parseBackupJSON } from '../utils/storage';
import { AppLogo } from './AppLogo';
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
  const native = isNativeApp();

  const flash = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(''), 3500);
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
    <section aria-label="Alarms and APK settings" className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Alarms & phone APK
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage real notifications, alarm sounds, backups, and your Android APK.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-blue-800"
        >
          {feedback}
        </div>
      )}

      {/* Notifications & Test */}
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-bold text-slate-900">Original notifications</h2>
            <p className="mt-0.5 text-sm text-slate-500">
              {native ? 'Android native alarm channel' : 'Browser & home screen alerts'} ·{' '}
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
            onClick={onTestAlarm}
            className="flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-blue-50 px-4 text-sm font-semibold text-blue-700 transition-colors hover:bg-blue-100"
          >
            <BellRing className="h-4 w-4" />
            Test alarm sound
          </button>
          <button
            type="button"
            onClick={handleTestNotification}
            className="flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50"
          >
            <Bell className="h-4 w-4" />
            Test notification
          </button>
        </div>
      </div>

      {/* Clock & Sound Preferences */}
      <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white px-5">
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

        <div className="flex items-center justify-between gap-4 py-4">
          <div>
            <p className="text-sm font-semibold text-slate-900">Vibration on alarm</p>
            <p className="text-xs text-slate-500">Vibrate supported phones while ringing</p>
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

        <div className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-semibold text-slate-900">Default alarm tone</p>
            <p className="text-xs text-slate-500">Used when creating new timetable tasks</p>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Default alarm tone"
              value={settings.defaultSound}
              onChange={(e) => onUpdateSettings({ defaultSound: e.target.value as AlarmSound })}
              className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
            >
              {ALARM_SOUNDS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                unlockAudio();
                playSoundOnce(settings.defaultSound);
              }}
              aria-label="Play default tone"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-blue-700 hover:bg-blue-50"
            >
              <Volume2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Android APK via GitHub */}
      <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-5">
        <div className="flex items-center gap-3">
          <AppLogo size={44} />
          <div>
            <h2 className="text-base font-bold text-slate-900">IT'S MAIPAINT PLANNER APK</h2>
            <p className="text-xs text-slate-600">
              Ready for GitHub Actions automatic Android APK build
            </p>
          </div>
        </div>

        <ol className="mt-4 space-y-2 text-sm text-slate-700">
          <li>
            <span className="font-semibold text-blue-700">1.</span> Push this project to your GitHub
            repository.
          </li>
          <li>
            <span className="font-semibold text-blue-700">2.</span> Open the{' '}
            <span className="font-semibold text-slate-900">Actions</span> tab and wait ~3 minutes for
            the Android build workflow to finish.
          </li>
          <li>
            <span className="font-semibold text-blue-700">3.</span> Download{' '}
            <span className="font-clock font-semibold text-slate-900">ITS-MAIPAINT-PLANNER-APK</span>{' '}
            and install it directly on your Android phone.
          </li>
        </ol>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <PWAInstallButton />
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
            <Smartphone className="h-3.5 w-3.5 text-blue-700" />
            Native Capacitor Local Notifications included
          </span>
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
