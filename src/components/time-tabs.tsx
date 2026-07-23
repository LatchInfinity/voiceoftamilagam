"use client";
import { useAppStore } from "@/store/app-store";
import { useLanguage } from "@/components/language-provider";
import type { TimePeriod } from "@/types";

const periods: TimePeriod[] = ["all", "morning", "afternoon", "evening", "night"];

export default function TimeTabs() {
  const { timeFilter, setTimeFilter } = useAppStore();
  const { t } = useLanguage();

  return (
    <div className="flex items-center gap-1 overflow-x-auto pb-1 scrollbar-none border-b border-border-light">
      {periods.map((p) => {
        const isActive = timeFilter === p;
        return (
          <button
            key={p}
            onClick={() => setTimeFilter(p)}
            className="relative px-3 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
            style={{
              color: isActive ? "var(--color-accent)" : "var(--color-foreground-secondary)",
              borderBottom: isActive ? "2px solid var(--color-accent)" : "2px solid transparent",
              marginBottom: "-1px",
            }}
          >
            {t(`timePeriods.${p}`)}
          </button>
        );
      })}
    </div>
  );
}
