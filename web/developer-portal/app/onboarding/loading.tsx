import { Skeleton } from '@arc/shared/components/Skeleton';

export default function Loading() {
  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      {/* Centered onboarding card */}
      <div className="w-full max-w-2xl space-y-6">
        <Skeleton width="240px" height="1.75rem" className="mx-auto" />
        <Skeleton width="320px" height="1rem" className="mx-auto" />
        <Skeleton variant="rectangular" height="320px" />
      </div>
    </div>
  );
}
