'use client';

interface PressProfile {
  press_temp_f: number;
  press_time_seconds: number;
  press_pressure: string;
  cooling_time_seconds: number;
}

interface PressProfileCardProps {
  pressProfile: PressProfile | null;
}

interface StatItemProps {
  label: string;
  value: string;
}

function StatItem({ label, value }: StatItemProps) {
  return (
    <div className="bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-3 text-center">
      <p className="text-lg font-display font-bold tabular-nums text-arc-text-1">{value}</p>
      <p className="text-[0.625rem] text-arc-text-3 uppercase tracking-wider mt-0.5">{label}</p>
    </div>
  );
}

export function PressProfileCard({ pressProfile }: PressProfileCardProps) {
  if (!pressProfile) {
    return (
      <p className="text-sm text-arc-text-3 py-2">No press profile configured</p>
    );
  }

  return (
    <div className="grid grid-cols-4 gap-2">
      <StatItem label="Temp °F"      value={`${pressProfile.press_temp_f}`} />
      <StatItem label="Dwell (sec)"  value={`${pressProfile.press_time_seconds}`} />
      <StatItem label="Pressure"     value={pressProfile.press_pressure} />
      <StatItem label="Cool (sec)"   value={`${pressProfile.cooling_time_seconds}`} />
    </div>
  );
}
