import { SkeletonKpiRow, Skeleton } from '@arc/shared/components/Skeleton';

export default function Loading() {
  return (
    <div className="space-y-6">
      {/* Title */}
      <div>
        <Skeleton width="200px" height="1.75rem" className="mb-2" />
        <Skeleton width="300px" height="1rem" />
      </div>
      {/* 4 KPI cards */}
      <SkeletonKpiRow count={4} />
      {/* Chart area */}
      <Skeleton variant="rectangular" height="260px" />
    </div>
  );
}
