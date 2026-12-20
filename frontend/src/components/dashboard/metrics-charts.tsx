"use client";

export interface SimpleBarPoint {
  label: string;
  value: number;
  secondary?: string;
}

export function SimpleBarChart({
  title,
  subtitle,
  data,
  valueFormatter = (v) => v.toLocaleString(),
  barColorClass = "bg-[#2563EB]",
  emptyMessage = "No recorded data yet.",
}: {
  title: string;
  subtitle?: string;
  data: SimpleBarPoint[];
  valueFormatter?: (value: number) => string;
  barColorClass?: string;
  emptyMessage?: string;
}) {
  const max = Math.max(...data.map((d) => d.value), 0);

  return (
    <div className="rounded-xl border border-blue-100 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-[#0F172A] dark:text-white">
          {title}
        </h3>
        {subtitle ? (
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        ) : null}
      </div>

      {data.length === 0 ? (
        <p className="py-8 text-center text-xs text-muted-foreground">
          {emptyMessage}
        </p>
      ) : (
        <div className="space-y-2.5">
          {data.map((point) => {
            const pct = max > 0 ? Math.max(4, (point.value / max) * 100) : 0;
            return (
              <div key={point.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                    {point.label}
                  </span>
                  <span className="font-mono font-semibold text-[#0F172A] dark:text-white">
                    {valueFormatter(point.value)}
                    {point.secondary ? (
                      <span className="ml-1 font-sans text-[11px] font-normal text-muted-foreground">
                        ({point.secondary})
                      </span>
                    ) : null}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all ${barColorClass}`}
                    style={{ width: `${point.value === 0 ? 0 : pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
