import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Timer, X } from 'lucide-react';
import type { AlarmSound } from '../types';
import { playSoundPreview, stopPreview, unlockAudio } from '../utils/audio';
import { showOriginalNotification } from '../utils/notifications';
import { formatMmSs } from '../utils/schedule';

interface FocusTimerModalProps {
  isOpen: boolean;
  title?: string;
  initialMinutes?: number;
  alarmSound: AlarmSound;
  alarmVolume: number;
  onClose: () => void;
}

const PRESETS = [15, 25, 45, 60];

export function FocusTimerModal({
  isOpen,
  title,
  initialMinutes = 25,
  alarmSound,
  alarmVolume,
  onClose,
}: FocusTimerModalProps) {
  const [totalSec, setTotalSec] = useState(initialMinutes * 60);
  const [remainingSec, setRemainingSec] = useState(initialMinutes * 60);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const endAtRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setRunning(false);
      setFinished(false);
      endAtRef.current = null;
      stopPreview();
      return;
    }
    const clamped = Math.max(5, Math.min(180, Math.round(initialMinutes || 25)));
    setTotalSec(clamped * 60);
    setRemainingSec(clamped * 60);
    setRunning(false);
    setFinished(false);
    endAtRef.current = null;
  }, [isOpen, initialMinutes, title]);

  useEffect(() => {
    if (!isOpen || !running) return;
    if (endAtRef.current === null) {
      endAtRef.current = Date.now() + remainingSec * 1000;
    }
    const tick = () => {
      if (endAtRef.current === null) return;
      const left = Math.max(0, Math.ceil((endAtRef.current - Date.now()) / 1000));
      setRemainingSec(left);
      if (left <= 0) {
        endAtRef.current = null;
        setRunning(false);
        setFinished(true);
        playSoundPreview(alarmSound, alarmVolume, 6000);
        void showOriginalNotification(
          title ? `Focus complete: ${title}` : 'Focus session complete',
          'Great work! Take a short break or move to your next task.',
          'maipaint-focus-done',
          alarmSound,
        );
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    window.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('visibilitychange', onVisible);
    };
  }, [isOpen, running, alarmSound, alarmVolume, title]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopPreview();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const progress = totalSec > 0 ? 1 - remainingSec / totalSec : 0;
  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  const selectPreset = (mins: number) => {
    stopPreview();
    endAtRef.current = null;
    setRunning(false);
    setFinished(false);
    setTotalSec(mins * 60);
    setRemainingSec(mins * 60);
  };

  const addFiveMinutes = () => {
    setFinished(false);
    setTotalSec((t) => t + 300);
    setRemainingSec((r) => r + 300);
    if (endAtRef.current !== null) {
      endAtRef.current += 300 * 1000;
    }
  };

  const handleToggle = () => {
    unlockAudio();
    stopPreview();
    if (finished) {
      setFinished(false);
      setRemainingSec(totalSec);
      endAtRef.current = Date.now() + totalSec * 1000;
      setRunning(true);
      return;
    }
    if (running) {
      endAtRef.current = null;
      setRunning(false);
    } else {
      endAtRef.current = Date.now() + remainingSec * 1000;
      setRunning(true);
    }
  };

  const handleReset = () => {
    stopPreview();
    endAtRef.current = null;
    setRunning(false);
    setFinished(false);
    setRemainingSec(totalSec);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="focus-timer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          stopPreview();
          onClose();
        }
      }}
    >
      <div className="w-full overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-w-sm sm:rounded-2xl">
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <span className="h-1.5 w-10 rounded-full bg-slate-200" />
        </div>

        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2">
            <Timer className="h-5 w-5 shrink-0 text-blue-600" />
            <h2 id="focus-timer-title" className="truncate text-base font-bold text-slate-900">
              {title ? title : 'Focus session'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              stopPreview();
              onClose();
            }}
            aria-label="Close focus timer"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 px-5 py-6 pb-safe text-center">
          {/* Progress Ring */}
          <div className="relative mx-auto flex h-48 w-48 items-center justify-center">
            <svg className="h-full w-full -rotate-90" viewBox="0 0 200 200" aria-hidden="true">
              <circle
                cx="100"
                cy="100"
                r={radius}
                fill="none"
                stroke="#EFF6FF"
                strokeWidth="12"
              />
              <circle
                cx="100"
                cy="100"
                r={radius}
                fill="none"
                stroke="#3B82F6"
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-[stroke-dashoffset] duration-300"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-clock text-4xl font-semibold tracking-tight text-slate-900">
                {formatMmSs(remainingSec)}
              </span>
              <span className="mt-1 text-xs font-medium text-blue-600">
                {finished ? 'Session complete' : running ? 'Stay focused' : 'Ready'}
              </span>
            </div>
          </div>

          {/* Preset Duration Selector */}
          <div className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 p-1">
            {PRESETS.map((mins) => {
              const active = totalSec === mins * 60;
              return (
                <button
                  key={mins}
                  type="button"
                  onClick={() => selectPreset(mins)}
                  className={`flex-1 whitespace-nowrap rounded-lg py-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-white text-blue-600 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mins}m
                </button>
              );
            })}
          </div>

          {/* Controls */}
          <div className="flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={handleReset}
              aria-label="Reset timer"
              className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50"
            >
              <RotateCcw className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={handleToggle}
              className="inline-flex h-12 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-blue-500 px-6 text-sm font-semibold text-white transition-colors hover:bg-blue-600 active:scale-[0.98]"
            >
              {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {finished ? 'Start again' : running ? 'Pause' : 'Start focus'}
            </button>

            <button
              type="button"
              onClick={addFiveMinutes}
              className="flex h-12 items-center justify-center whitespace-nowrap rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-600 transition-colors hover:bg-blue-100"
            >
              +5m
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
