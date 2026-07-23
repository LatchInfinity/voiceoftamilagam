"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Rss, ArrowLeft, RefreshCw, AlertTriangle, CheckCircle, XCircle, Loader2,
} from "lucide-react";

interface RSSSource {
  id: string;
  name: string;
  nameTa: string;
  feedUrl: string;
  category: string;
  active: boolean;
  lastFetchedAt: string | null;
  errorCount: number;
  lastError: string | null;
}

interface RSSData {
  databaseSources: RSSSource[];
}

export default function RSSMonitorPage() {
  const [data, setData] = useState<RSSData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const fetchData = useCallback(() => {
    setLoading(true);
    fetch("/api/admin/data?section=rss")
      .then((r) => r.json())
      .then((json) => { setData(json.data); setLoading(false); })
      .catch((e) => { setError(e.message); setLoading(false); });
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleToggle = async (sourceId: string, currentActive: boolean) => {
    setActionLoading(sourceId);
    setError(null);
    try {
      const res = await fetch("/api/admin/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle-feed", params: { feedId: sourceId, active: !currentActive } }),
      });
      const json = await res.json();
      if (!json.success) {
        setError(json.error || "Failed to toggle feed");
      }
      fetchData();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to toggle feed");
    }
    setActionLoading(null);
  };

  const handleRetry = async (sourceId: string) => {
    setActionLoading(sourceId);
    setError(null);
    try {
      const res = await fetch("/api/admin/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "manual-sync", params: { sourceId } }),
      });
      const json = await res.json();
      if (!json.success) {
        setError(json.error || "Sync failed");
      }
      fetchData();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Sync failed");
    }
    setActionLoading(null);
  };

  const handleSyncAll = async () => {
    setActionLoading("all");
    setError(null);
    try {
      const res = await fetch("/api/admin/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "manual-sync", params: {} }),
      });
      const json = await res.json();
      if (!json.success) {
        setError(json.error || "Sync failed");
      }
      fetchData();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Sync failed");
    }
    setActionLoading(null);
  };

  const sources = data?.databaseSources || [];
  const activeCount = sources.filter((s) => s.active).length;
  const failedCount = sources.filter((s) => s.errorCount > 5).length;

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
          <div className="flex-1">
            <h1 className="text-lg font-bold text-white flex items-center gap-2">
              <Rss size={20} className="text-teal-400" /> RSS Feed Monitor
            </h1>
            <p className="text-xs text-slate-400">Monitor and manage RSS feed sources</p>
          </div>
          <button
            onClick={handleSyncAll}
            disabled={actionLoading === "all"}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-500/20 text-teal-400 border border-teal-500/30 hover:bg-teal-500/30 transition-colors text-sm font-medium disabled:opacity-50"
          >
            {actionLoading === "all" ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
            Sync All
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6">
        {error && (
          <div className="flex items-center gap-2 px-4 py-3 rounded-xl mb-6 bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
            <AlertTriangle size={16} /> {error}
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-4 text-center">
            <p className="text-2xl font-bold text-white">{sources.length}</p>
            <p className="text-xs text-slate-400">Total Feeds</p>
          </div>
          <div className="rounded-xl border border-green-500/20 bg-green-500/5 p-4 text-center">
            <p className="text-2xl font-bold text-green-400">{activeCount}</p>
            <p className="text-xs text-slate-400">Active</p>
          </div>
          <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-4 text-center">
            <p className="text-2xl font-bold text-red-400">{failedCount}</p>
            <p className="text-xs text-slate-400">Failed</p>
          </div>
          <div className="rounded-xl border border-teal-500/20 bg-teal-500/5 p-4 text-center">
            <p className="text-2xl font-bold text-teal-400">{activeCount}</p>
            <p className="text-xs text-slate-400">Articles Today</p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-700/50 text-left">
                  <th className="px-4 py-3 text-slate-400 font-medium text-xs">Feed Name</th>
                  <th className="px-4 py-3 text-slate-400 font-medium text-xs">Category</th>
                  <th className="px-4 py-3 text-slate-400 font-medium text-xs">Status</th>
                  <th className="px-4 py-3 text-slate-400 font-medium text-xs">Last Success</th>
                  <th className="px-4 py-3 text-slate-400 font-medium text-xs">Errors</th>
                  <th className="px-4 py-3 text-slate-400 font-medium text-xs">Last Error</th>
                  <th className="px-4 py-3 text-slate-400 font-medium text-xs">Actions</th>
                </tr>
              </thead>
              <tbody>
                {sources.map((source) => (
                  <tr key={source.id} className="border-b border-slate-700/30 hover:bg-slate-700/20">
                    <td className="px-4 py-3 text-white font-medium">{source.nameTa || source.name}</td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-full text-[11px] bg-teal-500/10 text-teal-400 border border-teal-500/20">
                        {source.category}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {source.active ? (
                        <span className="flex items-center gap-1 text-green-400 text-xs">
                          <CheckCircle size={12} /> Active
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-red-400 text-xs">
                          <XCircle size={12} /> Inactive
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-300 text-xs">
                      {source.lastFetchedAt ? new Date(source.lastFetchedAt).toLocaleString() : "Never"}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs font-medium ${source.errorCount > 5 ? "text-red-400" : "text-slate-300"}`}>
                        {source.errorCount}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-400 max-w-[200px] truncate" title={source.lastError || ""}>
                      {source.lastError || "-"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {actionLoading === source.id ? (
                          <Loader2 size={14} className="animate-spin text-teal-400" />
                        ) : (
                          <>
                            <button
                              onClick={() => handleRetry(source.id)}
                              className="px-2 py-1 rounded-lg text-[11px] bg-teal-500/10 text-teal-400 border border-teal-500/20 hover:bg-teal-500/20 transition-colors"
                            >
                              Sync
                            </button>
                            <button
                              onClick={() => handleToggle(source.id, source.active)}
                              className={`px-2 py-1 rounded-lg text-[11px] border transition-colors ${
                                source.active
                                  ? "bg-red-500/10 text-red-400 border-red-500/20 hover:bg-red-500/20"
                                  : "bg-green-500/10 text-green-400 border-green-500/20 hover:bg-green-500/20"
                              }`}
                            >
                              {source.active ? "Disable" : "Enable"}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
