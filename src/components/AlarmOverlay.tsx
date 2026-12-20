import { BellRing, Check, Clock } from 'lucide-react';
import type { ActiveAlarm } from '../types';
import { formatTime } from '../utils/schedule';

interface AlarmOverlayProps {
  alarm: ActiveAlarm | null;
  use24Hour: boolean;
  onStop: (markDone: boolean) => void;
  onSnooze: (minutes: number) => void;
}

export function AlarmOverlay({ alarm, use24Hour, onStop, onSnooze }: AlarmOverlayProps) {
  if (!alarm) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-blue-950/75 p-4 backdrop-blur-sm"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="alarm-ringing-title"
    >
      <div className="w-full max-w-sm overflow-hidden rounded-3xl bg-white p-7 text-center shadow-2xl">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-700 text-white">
          <BellRing className="animate-gentle-ring h-8 w-8" />
        </div>

        <p className="mt-4 text-xs font-semibold text-blue-700">
          {alarm.kind === 'reminder' ? 'Upcoming reminder' : "It's time"}
        </p>

        <p className="font-clock mt-1 text-4xl font-semibold tracking-tight text-slate-900">
          {formatTime(alarm.item.startTime, use24Hour)}
        </p>

        <h2
          id="alarm-ringing-title"
          className="mt-3 text-xl font-bold text-slate-900"
          style={{ textWrap: 'balance' }}
        >
          {alarm.item.title}
        </h2>

        {alarm.item.notes && (
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{alarm.item.notes}</p>
        )}

        <div className="mt-6 space-y-2.5">
          <button
            type="button"
            onClick={() => onStop(true)}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 active:scale-[0.98]"
          >
            <Check className="h-4 w-4" />
            Stop & mark done
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onSnooze(5)}
              className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-blue-50 px-3 text-sm font-medium text-blue-700 transition-colors hover:bg-blue-100"
            >
              <Clock className="h-4 w-4" />
              Snooze 5 min
            </button>
            <button
              type="button"
              onClick={() => onStop(false)}
              className="flex h-11 items-center justify-center rounded-xl bg-slate-100 px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-200"
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
