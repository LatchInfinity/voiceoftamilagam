"use client";

import { useEffect, useState, useCallback } from "react";
import {
  ScrollText, ArrowLeft, RefreshCw, AlertTriangle, Search,
} from "lucide-react";

interface LogEntry {
  type: "sync" | "error";
  id: string;
  sourceName: string | null;
  timestamp: string;
  status: string;
  details: string;
  error: string | null;
}

export default function LogsPage() {
  const [data, setData] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [service, setService] = useState("");
  const [date, setDate] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const fetchData = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({ section: "logs" });
    if (service) params.set("service", service);
    if (date) params.set("date", date);
    fetch(`/api/admin/data?${params}`)
      .then((r) => r.json())
      .then((json) => { setData(json.data?.logs || []); setLoading(false); })
      .catch((e) => { setError(e.message); setLoading(false); });
  }, [service, date]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const filteredData = searchQuery
    ? data.filter((l) => (l.sourceName || "").toLowerCase().includes(searchQuery.toLowerCase()) || (l.details || "").toLowerCase().includes(searchQuery.toLowerCase()))
    : data;

  return (
    <div className="min-h-screen bg-slate-900">
      <div className="border-b border-slate-700/50 bg-slate-800/80 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center gap-4">
          <a href="/admin" className="w-8 h-8 rounded-lg flex items-center justify-center border border-slate-600 text-slate-400 hover:text-white transition-colors">
            <ArrowLeft size={16} />
          </a>
          <div>
            <h1 className="text-lg font-bold text-white flex items-center gap-2">
              <ScrollText size={20} className="text-teal-400" /> Logs
            </h1>
            <p className="text-xs text-slate-400">System activity and error logs</p>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6">
        {error && (
          <div className="flex items-center gap-2 px-4 py-3 rounded-xl mb-6 bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
            <AlertTriangle size={16} /> {error}
          </div>
        )}

        <div className="flex flex-wrap gap-3 mb-6">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search logs..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-sm placeholder:text-slate-500 focus:border-teal-500 focus:outline-none" />
          </div>
          <input type="text" value={service} onChange={(e) => setService(e.target.value)}
            placeholder="Service filter..."
            className="px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-sm placeholder:text-slate-500 focus:border-teal-500 focus:outline-none min-w-[150px]" />
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
            className="px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-sm focus:border-teal-500 focus:outline-none" />
        </div>

        <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 overflow-hidden">
          {loading ? (
            <div className="p-12 text-center"><RefreshCw size={20} className="animate-spin text-teal-400 mx-auto" /></div>
          ) : filteredData.length === 0 ? (
            <div className="p-12 text-center text-slate-500 text-sm">No logs found.</div>
          ) : (
            <div className="divide-y divide-slate-700/30 max-h-[600px] overflow-y-auto">
              {filteredData.map((log) => (
                <div key={`${log.type}-${log.id}`} className="px-5 py-3 hover:bg-slate-700/20 transition-colors">
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                        log.type === "sync" ? "bg-blue-500/10 text-blue-400 border border-blue-500/20" : "bg-red-500/10 text-red-400 border border-red-500/20"
                      }`}>
                        {log.type}
                      </span>
                      <span className="text-sm text-white">{log.sourceName || "System"}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                        log.status === "completed" || log.status === "success" ? "bg-green-500/10 text-green-400 border border-green-500/20" :
                        log.status === "error" ? "bg-red-500/10 text-red-400 border border-red-500/20" :
                        "bg-slate-500/10 text-slate-400 border border-slate-500/20"
                      }`}>
                        {log.status}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-400">{new Date(log.timestamp).toLocaleString()}</span>
                  </div>
                  <p className="text-xs text-slate-400 truncate">{log.details}</p>
                  {log.error && <p className="text-xs text-red-400 mt-1 truncate">{log.error}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
