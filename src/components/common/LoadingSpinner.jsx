import { Loader2 } from 'lucide-react';
import { cn } from '@/utils/cn';

export function LoadingSpinner({ label = 'Loading...', fullScreen = false, className }) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-3 text-slate-600 dark:text-slate-400',
        fullScreen ? 'min-h-screen bg-slate-50 dark:bg-slate-950' : 'py-12',
        className
      )}
    >
      <Loader2 className="h-7 w-7 animate-spin text-blue-800 dark:text-blue-400" />
      {label && <p className="text-sm font-medium">{label}</p>}
    </div>
  );
}

export function TableSkeleton({ rows = 6, cols = 5 }) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="border-b border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/40">
        <div className="h-4 w-48 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
      </div>
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {Array.from({ length: rows }).map((_, rIdx) => (
          <div key={rIdx} className="grid gap-4 px-4 py-3.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {Array.from({ length: cols }).map((__, cIdx) => (
              <div
                key={cIdx}
                className="h-4 animate-pulse rounded bg-slate-200/80 dark:bg-slate-800"
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
