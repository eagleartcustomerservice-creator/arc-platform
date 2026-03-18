import { Skeleton } from '@arc/shared/components/Skeleton';

export default function Loading() {
  return (
    <div className="space-y-6">
      {/* Title */}
      <Skeleton width="160px" height="1.75rem" />
      {/* 3 settings section cards */}
      <Skeleton variant="rectangular" height="180px" />
      <Skeleton variant="rectangular" height="180px" />
      <Skeleton variant="rectangular" height="180px" />
    </div>
  );
}
