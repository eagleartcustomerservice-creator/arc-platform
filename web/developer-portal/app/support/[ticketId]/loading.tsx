import { Skeleton } from '@arc/shared/components/Skeleton';

export default function Loading() {
  return (
    <div className="space-y-6">
      {/* Back link */}
      <Skeleton width="100px" height="1rem" />
      {/* Title + status badge */}
      <div className="flex items-center gap-3">
        <Skeleton width="300px" height="1.75rem" />
        <Skeleton width="80px" height="1.5rem" variant="rectangular" />
      </div>
      {/* Ticket description card */}
      <Skeleton variant="rectangular" height="160px" />
      {/* Messages thread */}
      <Skeleton variant="rectangular" height="200px" />
    </div>
  );
}
