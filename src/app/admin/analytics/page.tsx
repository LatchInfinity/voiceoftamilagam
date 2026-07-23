"use client";

import { useEffect, useState } from "react";
import {
  BarChart3, ArrowLeft, RefreshCw, AlertTriangle,
} from "lucide-react";

interface AnalyticsData {
  categoryDistribution: Array<{ category: string; count: number }>;
  sourceDistribution: Array<{ source: string; count: number }>;
  dailyArticleCounts: Array<{ date: string; count: number }>;
}

function BarChart({ title, data, dataKey, color }: { title: string; data: Array<{ [key: string]: string | number }>; dataKey: string; color: string }) {
  const max = Math.max(...data.map((d) => Number(d.count) || 0), 1);
  return (
    <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5">
      <h2 className="text-sm font-bold text-white mb-4">{title}</h2>
      <div className="space-y-2">
        {data.map((item) => (
          <div key={String(item[dataKey])}>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] text-slate-400 truncate max-w-[180px]">{String(item[dataKey])}</span>
              <span className="text-[11px] text-white font-medium">{String(item.count)}</span>
            </div>
            <div className="h-2 rounded-full bg-slate-700/50 overflow-hidden">
              <div className="h-full rounded-full transition-all duration-500" style={{ width: `${(Number(item.count) / max) * 100}%`, background: color }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch("/api/admin/data?section=analytics")
      .then((r) => r.json())
      .then((json) => { setData(json.data); setLoading(false); })
      .catch((e) => { setError(e.message); setLoading(false); });
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900">
        <RefreshCw size={24} className="animate-spin text-teal-400" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-900">
      <div className="border-b border-slate-700/50 bg-slate-800/80 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center gap-4">
          <a href="/admin" className="w-8 h-8 rounded-lg flex items-center justify-center border border-slate-600 text-slate-400 hover:text-white transition-colors">
            <ArrowLeft size={16} />
          </a>
          <div>
            <h1 className="text-lg font-bold text-white flex items-center gap-2">
              <BarChart3 size={20} className="text-teal-400" /> Analytics
            </h1>
            <p className="text-xs text-slate-400">Content distribution and trends</p>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6">
        {error && (
          <div className="flex items-center gap-2 px-4 py-3 rounded-xl mb-6 bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
            <AlertTriangle size={16} /> {error}
          </div>
        )}

        {data && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <BarChart title="Category Distribution" data={data.categoryDistribution} dataKey="category" color="#2dd4bf" />
            <BarChart title="Source Distribution" data={data.sourceDistribution} dataKey="source" color="#818cf8" />
            <BarChart title="Daily Article Counts (7 days)" data={data.dailyArticleCounts} dataKey="date" color="#f472b6" />
          </div>
        )}
      </div>
    </div>
  );
}
