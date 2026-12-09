"use client";

import { useEffect, useState, useCallback } from "react";
import {
  RefreshCw, ArrowLeft, AlertTriangle, CheckCircle, XCircle, Loader2, Play,
} from "lucide-react";

interface SyncLog {
  id: string;
  sourceId: string | null;
  sourceName: string | null;
  startedAt: string;
  completedAt: string | null;
  status: string;
  articlesFound: number;
  articlesNew: number;
  articlesDuplicate: number;
  error: string | null;
}

export default function SyncPage() {
  const [data, setData] = useState<SyncLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const fetchData = useCallback(() => {
    setLoading(true);
    fetch("/api/admin/data?section=sync")
      .then((r) => r.json())
      .then((json) => { setData(json.data || []); setLoading(false); })
      .catch((e) => { setError(e.message); setLoading(false); });
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    try {
      // The cron route needs the CRON_SECRET bearer token (which a browser cannot send)
      // and skips recent syncs; the admin action uses the admin session cookie instead.
      const res = await fetch("/api/admin/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "manual-sync", params: {} }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) {
        setError(json.error || `Sync failed (HTTP ${res.status})`);
      }
      fetchData();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  };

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
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <a href="/admin" className="w-8 h-8 rounded-lg flex items-center justify-center border border-slate-600 text-slate-400 hover:text-white transition-colors">
              <ArrowLeft size={16} />
            </a>
            <div>
              <h1 className="text-lg font-bold text-white flex items-center gap-2">
                <RefreshCw size={20} className="text-teal-400" /> Sync Pipeline
              </h1>
              <p className="text-xs text-slate-400">Monitor feed synchronization operations</p>
            </div>
          </div>
          <button onClick={handleSync} disabled={syncing}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-500/10 border border-teal-500/20 text-teal-400 text-sm font-medium hover:bg-teal-500/20 transition-colors disabled:opacity-50">
            {syncing ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
            {syncing ? "Syncing..." : "Trigger Sync"}
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6">
        {error && (
          <div className="flex items-center gap-2 px-4 py-3 rounded-xl mb-6 bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
            <AlertTriangle size={16} /> {error}
          </div>
        )}

        <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 overflow-hidden">
          {data.length === 0 ? (
            <div className="p-12 text-center text-slate-500 text-sm">No sync operations recorded yet.</div>
          ) : (
            <div className="divide-y divide-slate-700/30">
              {data.map((log) => {
                const duration = log.completedAt
                  ? Math.round((new Date(log.completedAt).getTime() - new Date(log.startedAt).getTime()) / 1000)
                  : null;
                return (
                  <div key={log.id} className="px-5 py-4 hover:bg-slate-700/20 transition-colors">
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-3">
                        {log.status === "completed" ? (
                          <CheckCircle size={14} className="text-green-400" />
                        ) : log.status === "error" ? (
                          <XCircle size={14} className="text-red-400" />
                        ) : (
                          <RefreshCw size={14} className="text-yellow-400 animate-spin" />
                        )}
                        <span className="text-sm font-medium text-white">{log.sourceName || "Full Sync"}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                          log.status === "completed" ? "bg-green-500/10 text-green-400 border border-green-500/20" :
                          log.status === "error" ? "bg-red-500/10 text-red-400 border border-red-500/20" :
                          "bg-yellow-500/10 text-yellow-400 border border-yellow-500/20"
                        }`}>
                          {log.status}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-400">{new Date(log.startedAt).toLocaleString()}</span>
                    </div>
                    <div className="flex items-center gap-4 text-[11px] text-slate-400 ml-7">
                      <span>Found: <span className="text-white">{log.articlesFound}</span></span>
                      <span>New: <span className="text-green-400">{log.articlesNew}</span></span>
                      <span>Dup: <span className="text-slate-300">{log.articlesDuplicate}</span></span>
                      {duration !== null && <span>Duration: <span className="text-white">{duration}s</span></span>}
                    </div>
                    {log.error && (
                      <p className="mt-1 text-[11px] text-red-400 ml-7 truncate" title={log.error}>{log.error}</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
