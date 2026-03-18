import { Skeleton } from '@arc/shared/components/Skeleton';

export default function Loading() {
  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      {/* Centered login form */}
      <div className="w-full max-w-md space-y-6">
        <Skeleton width="180px" height="1.75rem" className="mx-auto" />
        <Skeleton width="260px" height="1rem" className="mx-auto" />
        <div className="space-y-4">
          <Skeleton variant="rectangular" height="2.5rem" />
          <Skeleton variant="rectangular" height="2.5rem" />
          <Skeleton variant="rectangular" height="2.5rem" />
        </div>
      </div>
    </div>
  );
}
