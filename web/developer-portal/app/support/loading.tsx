import { Skeleton } from '@arc/shared/components/Skeleton';

export default function Loading() {
  return (
    <div className="space-y-6">
      {/* Title + action button */}
      <div className="flex items-center justify-between">
        <Skeleton width="160px" height="1.75rem" />
        <Skeleton width="130px" height="2.25rem" variant="rectangular" />
      </div>
      {/* Filter tabs skeleton */}
      <div className="flex gap-2">
        <Skeleton width="60px" height="2rem" variant="rectangular" />
        <Skeleton width="60px" height="2rem" variant="rectangular" />
        <Skeleton width="80px" height="2rem" variant="rectangular" />
        <Skeleton width="70px" height="2rem" variant="rectangular" />
        <Skeleton width="60px" height="2rem" variant="rectangular" />
      </div>
      {/* Ticket list */}
      <div className="space-y-3">
        <Skeleton variant="rectangular" height="80px" />
        <Skeleton variant="rectangular" height="80px" />
        <Skeleton variant="rectangular" height="80px" />
        <Skeleton variant="rectangular" height="80px" />
      </div>
    </div>
  );
}
