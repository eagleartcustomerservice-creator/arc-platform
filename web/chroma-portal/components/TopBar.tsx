'use client';

import { useRouter } from 'next/navigation';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { GlobalSearch } from './GlobalSearch';
import { NotificationCenter } from './NotificationCenter';
import { CollaborationPresence } from './CollaborationPresence';
import { useCortexRail, CortexAvatar } from '@arc/shared/components/CortexRail';

export function TopBar() {
  const router = useRouter();
  const { logout } = useAuth();
  const { toggle } = useCortexRail();

  const handleSignOut = async () => {
    await logout();
    router.push('/login');
  };

  return (
    <header
      className="sticky top-0 z-20 flex h-[var(--arc-topbar-height)] items-center justify-between border-b border-arc-border-1 bg-arc-bg-1/80 px-[var(--arc-page-x)] backdrop-blur-xl lg:px-[var(--arc-page-x-lg)]"
    >
      {/* Left — identity / title */}
      <div className="flex items-center gap-3 shrink-0">
        <p className="text-sm font-medium text-arc-text-3" aria-label="Current section">
          Capture Studio
        </p>
        <span className="h-4 w-px bg-arc-border-2" aria-hidden="true" />
        <span
          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-arc-border-2 bg-arc-bg-2 text-xs font-semibold text-arc-text-2"
          aria-label="Admin avatar"
        >
          A
        </span>
        <span className="text-xs text-arc-text-3">Admin</span>
        <span className="h-4 w-px bg-arc-border-2" aria-hidden="true" />
        <button
          onClick={handleSignOut}
          className="text-xs text-arc-text-3 hover:text-arc-text-1 transition-colors"
        >
          Sign Out
        </button>
      </div>

      {/* Center — search + notifications */}
      <div className="flex flex-1 items-center justify-center gap-3">
        <GlobalSearch />
        <NotificationCenter />
      </div>

      {/* Right — active members + AI assistant */}
      <div className="flex items-center gap-3 shrink-0">
        <CollaborationPresence />
        <button
          onClick={toggle}
          className="p-1.5 rounded-[var(--arc-radius-button)] text-arc-text-3 hover:text-arc-gold-1 hover:bg-arc-gold-dim transition-colors"
          aria-label="Toggle Cortex"
          title="Cortex (⌘⇧K)"
        >
          <CortexAvatar size={22} />
        </button>
      </div>
    </header>
  );
}
