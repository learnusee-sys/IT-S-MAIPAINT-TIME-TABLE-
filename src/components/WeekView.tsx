import { AlertTriangle, Bell, Plus } from 'lucide-react';
import {
  DAY_META,
  type DayIndex,
  type PrayerTimeItem,
  type ScheduleItem,
  type ScheduleMode,
} from '../types';
import { formatTime, getDayConflictMap, itemsForDay } from '../utils/schedule';

interface WeekViewProps {
  items: ScheduleItem[];
  prayers: PrayerTimeItem[];
  activeMode: ScheduleMode;
  todayDay: DayIndex;
  use24Hour: boolean;
  onSwitchMode: (mode: ScheduleMode) => void;
  onSelectDay: (day: DayIndex) => void;
  onEditItem: (item: ScheduleItem) => void;
  onAddForDay: (day: DayIndex) => void;
}

export function WeekView({
  items,
  prayers,
  activeMode,
  todayDay,
  use24Hour,
  onSwitchMode,
  onSelectDay,
  onEditItem,
  onAddForDay,
}: WeekViewProps) {
  return (
    <section aria-label="Weekly timetable" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {activeMode === 'exam' ? 'Exam week' : 'Weekly timetable'}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {activeMode === 'exam'
              ? 'Exam mode active · Daily timetable paused'
              : 'Daily mode active · Exam timetable paused'}
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => onSwitchMode('daily')}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeMode === 'daily'
                ? 'bg-white text-blue-600 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Daily
          </button>
          <button
            type="button"
            onClick={() => onSwitchMode('exam')}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeMode === 'exam'
                ? 'bg-white text-blue-600 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Exam
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {DAY_META.map((day) => {
          const dayItems = itemsForDay(items, day.index);
          const { map: conflictMap, taskClashCount } = getDayConflictMap(items, prayers, day.index);
          const isToday = day.index === todayDay;

          return (
            <div
              key={day.index}
              className={`flex w-full min-w-0 flex-col overflow-hidden rounded-2xl border p-4 transition-colors ${
                taskClashCount > 0
                  ? 'border-amber-300 bg-amber-50/30'
                  : isToday
                    ? 'border-blue-200 bg-blue-50/40'
                    : 'border-slate-200 bg-white'
              }`}
            >
              <div className="mb-3 flex min-w-0 items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onSelectDay(day.index)}
                  className="min-w-0 flex-1 overflow-hidden rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  <span className="text-base font-bold text-slate-900">{day.full}</span>
                  <span className="ml-2 text-xs text-slate-500">
                    {isToday ? 'Today · ' : ''}
                    {dayItems.length} {dayItems.length === 1 ? 'task' : 'tasks'}
                    {taskClashCount > 0 && (
                      <span className="font-semibold text-amber-700">
                        {' '}
                        · {taskClashCount} {taskClashCount === 1 ? 'clash' : 'clashes'}
                      </span>
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onAddForDay(day.index)}
                  aria-label={`Add task for ${day.full}`}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-blue-600 transition-colors hover:bg-blue-100/80"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>

              {dayItems.length === 0 ? (
                <p className="py-3 text-sm text-slate-400">No activities planned yet.</p>
              ) : (
                <ul className="w-full divide-y divide-slate-100">
                  {dayItems.map((item) => {
                    const hasTaskClash = (conflictMap[item.id] || []).some(
                      (c) => c.kind === 'exact' || c.kind === 'overlap',
                    );
                    return (
                      <li key={`${day.index}-${item.id}`} className="w-full min-w-0 overflow-hidden">
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => onEditItem(item)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onEditItem(item);
                            }
                          }}
                          className="flex min-h-[44px] w-full min-w-0 cursor-pointer items-center gap-3 overflow-hidden py-2 text-left transition-colors hover:text-blue-600"
                        >
                          <span
                            className={`font-clock w-16 shrink-0 text-xs font-medium ${
                              hasTaskClash ? 'text-amber-700' : 'text-blue-600'
                            }`}
                          >
                            {formatTime(item.startTime, use24Hour)}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">
                            {item.title}
                          </span>
                          {hasTaskClash && (
                            <AlertTriangle
                              className="h-3.5 w-3.5 shrink-0 text-amber-600"
                              aria-label="Time conflict"
                            />
                          )}
                          {item.alarmEnabled && (
                            <Bell className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-label="Alarm on" />
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
