// Grey placeholders shown while content loads, so the page keeps its shape instead of jumping
export function Skeleton({ className = '' }: Readonly<{ className?: string }>) {
  return <div className={`animate-pulse rounded bg-gray-200 ${className}`} aria-hidden="true" />;
}

export function PostSkeleton() {
  return (
    <div className="card p-4 space-y-3" aria-busy="true" data-testid="post-skeleton">
      <div className="flex items-center gap-3">
        <Skeleton className="w-9 h-9 rounded-full" />
        <div className="flex-1 space-y-2"><Skeleton className="h-3 w-1/3" /><Skeleton className="h-3 w-1/4" /></div>
      </div>
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-5/6" />
      <Skeleton className="h-48 w-full" />
    </div>
  );
}

export function PageFallback() {
  return (
    <div className="max-w-xl mx-auto py-6 px-4 space-y-4" role="status" aria-label="Loading">
      <Skeleton className="h-8 w-1/3" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}
