"use client";
import { Zap, Clock, Calendar } from "lucide-react";
import type { TimeFilter as TimeFilterType } from "@/types";
import { useLanguage } from "@/components/language-provider";

const FILTERS: { id: TimeFilterType; labelKey: string; icon: React.ReactNode }[] = [
  { id: "all", labelKey: "timeFilters.all", icon: <Clock size={12} /> },
  { id: "last-hour", labelKey: "timeFilters.lastHour", icon: <Zap size={12} /> },
  { id: "today", labelKey: "timeFilters.today", icon: <Calendar size={12} /> },
  { id: "last-3-days", labelKey: "timeFilters.last3Days", icon: <Calendar size={12} /> },
];

export default function TimeFilter({
  active,
  onSelect,
}: {
  active: TimeFilterType;
  onSelect: (f: TimeFilterType) => void;
}) {
  const { t } = useLanguage();

  return (
    <div className="notranslate flex items-center gap-1" translate="no">
      {FILTERS.map((f) => (
        <button
          key={f.id}
          onClick={() => onSelect(f.id)}
          className="flex items-center gap-1 px-2.5 py-1 text-[10px] font-semibold rounded-sm cursor-pointer transition-colors"
          style={{
            color: active === f.id ? "var(--color-breaking)" : "var(--color-foreground-secondary)",
            background: active === f.id ? "var(--color-breaking-glow)" : "transparent",
            border: active === f.id ? "1px solid var(--color-breaking)" : "1px solid transparent",
          }}
        >
          {f.icon}
          {t(f.labelKey)}
        </button>
      ))}
    </div>
  );
}
