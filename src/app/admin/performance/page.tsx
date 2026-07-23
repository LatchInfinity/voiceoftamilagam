"use client";

import { useEffect, useState } from "react";
import {
  Gauge, ArrowLeft, RefreshCw, AlertTriangle,
} from "lucide-react";

interface SyncTiming {
  sourceName: string | null;
  startedAt: string;
  completedAt: string | null;
  status: string;
  articlesFound: number;
  articlesNew: number;
}

interface PerformanceData {
  syncTimings: SyncTiming[];
  averages: { syncDurationMs: number; articlesPerSync: number };
  last24Hours: { totalSyncs: number; successfulSyncs: number; successRate: number };
}

export default function PerformancePage() {
  const [data, setData] = useState<PerformanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch("/api/admin/data?section=performance")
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
              <Gauge size={20} className="text-teal-400" /> Performance Dashboard
            </h1>
            <p className="text-xs text-slate-400">System performance metrics and timing analysis</p>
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
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5 text-center">
                <p className="text-2xl font-bold text-white">{(data.averages.syncDurationMs / 1000).toFixed(1)}s</p>
                <p className="text-xs text-slate-400 mt-1">Avg Sync Duration</p>
              </div>
              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5 text-center">
                <p className="text-2xl font-bold text-teal-400">{data.averages.articlesPerSync}</p>
                <p className="text-xs text-slate-400 mt-1">Avg Articles/Sync</p>
              </div>
              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5 text-center">
                <p className="text-2xl font-bold text-white">{data.last24Hours.totalSyncs}</p>
                <p className="text-xs text-slate-400 mt-1">Syncs in 24h</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5">
                <h2 className="text-sm font-bold text-white mb-3">Success Rate (24h)</h2>
                <div className="flex items-center gap-4">
                  <div className="flex-1">
                    <div className="h-4 rounded-full bg-slate-700/50 overflow-hidden">
                      <div className="h-full rounded-full bg-green-500 transition-all duration-500"
                        style={{ width: `${data.last24Hours.successRate}%` }} />
                    </div>
                  </div>
                  <span className="text-lg font-bold text-green-400">{data.last24Hours.successRate}%</span>
                </div>
                <p className="text-xs text-slate-400 mt-2">{data.last24Hours.successfulSyncs} / {data.last24Hours.totalSyncs} successful</p>
              </div>

              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5">
                <h2 className="text-sm font-bold text-white mb-3">RSS Success Rate</h2>
                <div className="h-4 rounded-full bg-slate-700/50 overflow-hidden mb-2">
                  <div className="h-full rounded-full bg-teal-500 transition-all duration-500"
                    style={{ width: `${data.last24Hours.successRate}%` }} />
                </div>
                <p className="text-xs text-slate-400">{data.last24Hours.successRate}% success rate</p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-700/50">
                <h2 className="text-sm font-bold text-white">Recent Sync Timings</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-700/30 text-left">
                      <th className="px-4 py-2 text-slate-400 font-medium text-xs">Source</th>
                      <th className="px-4 py-2 text-slate-400 font-medium text-xs">Status</th>
                      <th className="px-4 py-2 text-slate-400 font-medium text-xs">Duration</th>
                      <th className="px-4 py-2 text-slate-400 font-medium text-xs">Found</th>
                      <th className="px-4 py-2 text-slate-400 font-medium text-xs">New</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.syncTimings.slice(0, 20).map((t, i) => {
                      const dur = t.completedAt ? Math.round((new Date(t.completedAt).getTime() - new Date(t.startedAt).getTime()) / 1000) : null;
                      return (
                        <tr key={i} className="border-b border-slate-700/20 hover:bg-slate-700/20">
                          <td className="px-4 py-2 text-white text-xs">{t.sourceName || "Full"}</td>
                          <td className="px-4 py-2">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                              t.status === "completed" ? "bg-green-500/10 text-green-400 border border-green-500/20" : "bg-red-500/10 text-red-400 border border-red-500/20"
                            }`}>{t.status}</span>
                          </td>
                          <td className="px-4 py-2 text-slate-300 text-xs">{dur !== null ? `${dur}s` : "-"}</td>
                          <td className="px-4 py-2 text-slate-300 text-xs">{t.articlesFound}</td>
                          <td className="px-4 py-2 text-green-400 text-xs">{t.articlesNew}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
