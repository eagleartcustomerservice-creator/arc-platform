export default function NotificationsPage() {
  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-arc-text-1 font-display">
          Notifications
        </h1>
        <p className="mt-1 text-sm text-arc-text-3">
          Central inbox for platform alerts and operational updates.
        </p>
      </header>

      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6">
        <p className="text-sm text-arc-text-2">
          Notification history is available from the top-right bell menu. Full archival and filtering
          controls can be added here as a follow-up.
        </p>
      </div>
    </div>
  );
}
