import { useEffect, useState } from 'react';
import { BellRing, Check, Clock, Volume2 } from 'lucide-react';
import { getAlarmSoundMeta, type ActiveAlarm } from '../types';
import { formatTime } from '../utils/schedule';

interface AlarmOverlayProps {
  alarm: ActiveAlarm | null;
  use24Hour: boolean;
  autoRepeatMissed: boolean;
  onStop: (markDone: boolean) => void;
  onSnooze: (minutes: number) => void;
  onMissedTimeout: () => void;
}

const RING_CYCLE_SECONDS = 60;

export function AlarmOverlay({
  alarm,
  use24Hour,
  autoRepeatMissed,
  onStop,
  onSnooze,
  onMissedTimeout,
}: AlarmOverlayProps) {
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!alarm) {
      setElapsedSec(0);
      return;
    }
    setElapsedSec(0);
    const interval = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - alarm.triggeredAt) / 1000);
      setElapsedSec(elapsed);
      if (elapsed >= RING_CYCLE_SECONDS) {
        window.clearInterval(interval);
        onMissedTimeout();
      }
    }, 500);
    return () => window.clearInterval(interval);
  }, [alarm, onMissedTimeout]);

  if (!alarm) return null;

  const soundMeta = getAlarmSoundMeta(alarm.item.sound);
  const remaining = Math.max(0, RING_CYCLE_SECONDS - elapsedSec);
  const pct = Math.max(0, Math.min(100, (remaining / RING_CYCLE_SECONDS) * 100));

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col justify-between bg-blue-700 px-6 py-10 text-white pt-safe pb-safe"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="alarm-ringing-title"
    >
      {/* Top ringing label & sound name */}
      <div className="mx-auto flex w-full max-w-md flex-col items-center text-center">
        <div className="flex items-center gap-2 text-xs font-semibold text-blue-100">
          <Volume2 className="h-4 w-4" />
          <span>
            {alarm.kind === 'reminder' ? 'Upcoming alert' : 'Alarm ringing'} · {soundMeta.label}
          </span>
        </div>

        <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-white/20">
          <div
            className="h-full origin-left rounded-full bg-white transition-transform duration-500"
            style={{ transform: `scaleX(${pct / 100})` }}
          />
        </div>
        <p className="font-clock mt-1.5 text-xs text-blue-100">
          Ringing · {remaining}s left
          {autoRepeatMissed ? ' · Auto-repeats if missed' : ''}
        </p>
      </div>

      {/* Center huge clock & task title */}
      <div className="mx-auto flex w-full max-w-md flex-col items-center text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-white/15 text-white ring-1 ring-white/25">
          <BellRing className="animate-gentle-ring h-10 w-10" />
        </div>

        <p className="font-clock mt-6 text-5xl font-semibold tracking-tight text-white sm:text-6xl">
          {formatTime(alarm.item.startTime, use24Hour)}
        </p>

        <h2
          id="alarm-ringing-title"
          className="mt-4 text-2xl font-bold leading-tight text-white sm:text-3xl"
          style={{ textWrap: 'balance' }}
        >
          {alarm.item.title}
        </h2>

        {alarm.item.notes && (
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-blue-100">
            {alarm.item.notes}
          </p>
        )}
      </div>

      {/* Bottom impossible-to-miss thumb actions */}
      <div className="mx-auto w-full max-w-md space-y-3">
        <button
          type="button"
          onClick={() => onStop(true)}
          className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-white px-6 text-base font-bold text-blue-800 shadow-lg transition-transform hover:bg-blue-50 active:scale-[0.98]"
        >
          <Check className="h-5 w-5 stroke-[2.5]" />
          Stop & mark done
        </button>

        <div className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => onSnooze(5)}
            className="flex h-12 items-center justify-center gap-1 whitespace-nowrap rounded-2xl bg-white/15 px-2 text-sm font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/25 active:scale-[0.98]"
          >
            <Clock className="h-4 w-4 shrink-0" />
            5 min
          </button>
          <button
            type="button"
            onClick={() => onSnooze(10)}
            className="flex h-12 items-center justify-center gap-1 whitespace-nowrap rounded-2xl bg-white/15 px-2 text-sm font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/25 active:scale-[0.98]"
          >
            <Clock className="h-4 w-4 shrink-0" />
            10 min
          </button>
          <button
            type="button"
            onClick={() => onStop(false)}
            className="flex h-12 items-center justify-center whitespace-nowrap rounded-2xl bg-blue-900/50 px-2 text-sm font-semibold text-blue-50 transition-colors hover:bg-blue-900/70 active:scale-[0.98]"
          >
            Stop
          </button>
        </div>
      </div>
    </div>
  );
}
