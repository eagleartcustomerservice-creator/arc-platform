import { Skeleton } from '@arc/shared/components/Skeleton';

export default function Loading() {
  return (
    <div className="space-y-6">
      {/* Title */}
      <Skeleton width="200px" height="1.75rem" />
      {/* Current plan summary */}
      <Skeleton variant="rectangular" height="80px" />
      {/* Plan grid -- 4 columns */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Skeleton variant="rectangular" height="280px" />
        <Skeleton variant="rectangular" height="280px" />
        <Skeleton variant="rectangular" height="280px" />
        <Skeleton variant="rectangular" height="280px" />
      </div>
    </div>
  );
}
