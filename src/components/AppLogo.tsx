import { useState } from 'react';

interface AppLogoProps {
  size?: number;
  className?: string;
}

export function AppLogo({ size = 36, className = '' }: AppLogoProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center rounded-xl bg-blue-500 text-white ${className}`}
        style={{ width: size, height: size }}
        aria-label="IT'S MAIPAINT PLANNER logo"
      >
        <svg viewBox="0 0 32 32" className="h-[68%] w-[68%]" fill="none" stroke="currentColor" strokeWidth="2.4">
          <circle cx="16" cy="17" r="10" strokeDasharray="46 18" strokeDashoffset="-12" strokeLinecap="round" />
          <rect x="10" y="7" width="12" height="5" rx="1.5" fill="currentColor" stroke="none" />
          <path d="M16 17l-4-2.5M16 17l4.5-3" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  return (
    <img
      src="/pwa-192x192.png"
      alt="IT'S MAIPAINT PLANNER logo"
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-xl object-cover ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
