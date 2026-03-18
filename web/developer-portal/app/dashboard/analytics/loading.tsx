import { SkeletonKpiRow, Skeleton } from '@arc/shared/components/Skeleton';

export default function Loading() {
  return (
    <div className="space-y-6">
      {/* Title */}
      <Skeleton width="180px" height="1.75rem" />
      {/* KPI row */}
      <SkeletonKpiRow count={4} />
      {/* Bar chart skeleton */}
      <Skeleton variant="rectangular" height="320px" />
      {/* Secondary chart */}
      <Skeleton variant="rectangular" height="200px" />
    </div>
  );
}
