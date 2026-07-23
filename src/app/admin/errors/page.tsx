"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle as AlertIcon, ArrowLeft, RefreshCw, AlertTriangle, Filter,
} from "lucide-react";

interface FeedError {
  id: string;
  sourceId: string | null;
  sourceName: string | null;
  errorType: string | null;
  errorMessage: string | null;
  occurredAt: string;
}

export default function ErrorsPage() {
  const [data, setData] = useState<FeedError[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState("all");

  useEffect(() => {
    setLoading(true);
    fetch("/api/admin/data?section=errors")
      .then((r) => r.json())
      .then((json) => { setData(json.data || []); setLoading(false); })
      .catch((e) => { setError(e.message); setLoading(false); });
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900">
        <RefreshCw size={24} className="animate-spin text-teal-400" />
      </div>
    );
  }

  const errorTypes = [...new Set(data.map((e) => e.errorType).filter(Boolean))];
  const filtered = activeTab === "all" ? data : data.filter((e) => e.errorType === activeTab);

  return (
    <div className="min-h-screen bg-slate-900">
      <div className="border-b border-slate-700/50 bg-slate-800/80 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center gap-4">
          <a href="/admin" className="w-8 h-8 rounded-lg flex items-center justify-center border border-slate-600 text-slate-400 hover:text-white transition-colors">
            <ArrowLeft size={16} />
          </a>
          <div>
            <h1 className="text-lg font-bold text-white flex items-center gap-2">
              <AlertIcon size={20} className="text-red-400" /> Error Center
            </h1>
            <p className="text-xs text-slate-400">View and manage system errors</p>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6">
        {error && (
          <div className="flex items-center gap-2 px-4 py-3 rounded-xl mb-6 bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
            <AlertTriangle size={16} /> {error}
          </div>
        )}

        <div className="flex items-center gap-2 mb-6 overflow-x-auto">
          <Filter size={14} className="text-slate-400 shrink-0" />
          <button onClick={() => setActiveTab("all")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === "all" ? "bg-teal-500/20 text-teal-400 border border-teal-500/30" : "bg-slate-800/50 text-slate-400 border border-slate-700/50 hover:text-white"
            }`}>
            All ({data.length})
          </button>
          {errorTypes.map((t) => (
            <button key={t} onClick={() => setActiveTab(t!)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === t ? "bg-teal-500/20 text-teal-400 border border-teal-500/30" : "bg-slate-800/50 text-slate-400 border border-slate-700/50 hover:text-white"
              }`}>
              {t} ({data.filter((e) => e.errorType === t).length})
            </button>
          ))}
        </div>

        <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 overflow-hidden">
          {filtered.length === 0 ? (
            <div className="p-12 text-center text-slate-500 text-sm">No errors recorded.</div>
          ) : (
            <div className="divide-y divide-slate-700/30">
              {filtered.map((err) => (
                <div key={err.id} className="px-5 py-3 hover:bg-slate-700/20 transition-colors">
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-medium text-white">{err.sourceName || "Unknown"}</span>
                      {err.errorType && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] bg-red-500/10 text-red-400 border border-red-500/20">
                          {err.errorType}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400">{new Date(err.occurredAt).toLocaleString()}</span>
                  </div>
                  <p className="text-xs text-slate-400 ml-0 truncate" title={err.errorMessage || ""}>
                    {err.errorMessage || "No error message"}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
