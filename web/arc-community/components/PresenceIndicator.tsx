'use client';

interface PresenceIndicatorProps {
  online: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function PresenceIndicator({ online, size = 'sm', className = '' }: PresenceIndicatorProps) {
  const sizeMap = {
    sm: 'w-2 h-2',
    md: 'w-2.5 h-2.5',
    lg: 'w-3 h-3',
  };

  return (
    <span
      className={[
        'inline-block rounded-full border-2 border-arc-bg-1 shrink-0',
        sizeMap[size],
        online ? 'bg-emerald-400' : 'bg-arc-text-3/30',
        className,
      ].join(' ')}
      title={online ? 'Online' : 'Offline'}
    />
  );
}

interface AvatarWithPresenceProps {
  name: string;
  online?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function AvatarWithPresence({ name, online = false, size = 'md', className = '' }: AvatarWithPresenceProps) {
  const sizeMap = {
    sm: { container: 'w-7 h-7', text: 'text-[0.625rem]', dot: 'sm' as const },
    md: { container: 'w-9 h-9', text: 'text-[0.75rem]', dot: 'sm' as const },
    lg: { container: 'w-12 h-12', text: 'text-base', dot: 'md' as const },
  };

  const s = sizeMap[size];
  const initial = (name ?? '?').charAt(0).toUpperCase();

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      <div className={`${s.container} rounded-full bg-arc-gold-dim border border-arc-border-2 flex items-center justify-center`}>
        <span className={`${s.text} font-semibold text-arc-gold-1`}>{initial}</span>
      </div>
      <PresenceIndicator
        online={online}
        size={s.dot}
        className="absolute -bottom-0.5 -right-0.5"
      />
    </div>
  );
}
