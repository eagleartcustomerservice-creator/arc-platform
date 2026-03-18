import { Skeleton } from '@arc/shared/components/Skeleton';

export default function Loading() {
  return (
    <div className="space-y-6">
      {/* Title + action button */}
      <div className="flex items-center justify-between">
        <Skeleton width="160px" height="1.75rem" />
        <Skeleton width="120px" height="2.25rem" variant="rectangular" />
      </div>
      {/* 3 key cards */}
      <div className="space-y-4">
        <Skeleton variant="rectangular" height="120px" />
        <Skeleton variant="rectangular" height="120px" />
        <Skeleton variant="rectangular" height="120px" />
      </div>
    </div>
  );
}
