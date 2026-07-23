"use client";

import { useEffect, useState } from "react";
import {
  Settings, ArrowLeft, RefreshCw, AlertTriangle,
} from "lucide-react";

interface SettingsData {
  newsRetentionDays: number;
  newsPerCategory: number;
  syncIntervalMinutes: number;
  videoEnabled: boolean;
  videoDurationSeconds: number;
  videoResolution: string;
  videoStyle: string;
  videoStorage: string;
  videoAutoDeleteDays: number;
  categories: string[];
  rssSourcesCount: number;
  activeRssSourcesCount: number;
}

function SettingRow({ label, value }: { label: string; value: string | number | boolean }) {
  const display = typeof value === "boolean" ? (value ? "Enabled" : "Disabled") : String(value);
  const color = typeof value === "boolean" ? (value ? "text-green-400" : "text-red-400") : "text-white";
  return (
    <div className="flex items-center justify-between py-3 border-b border-slate-700/30 last:border-0">
      <span className="text-sm text-slate-400">{label}</span>
      <span className={`text-sm font-medium ${color}`}>{display}</span>
    </div>
  );
}

export default function SettingsPage() {
  const [data, setData] = useState<SettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch("/api/admin/data?section=settings")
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
              <Settings size={20} className="text-teal-400" /> Settings
            </h1>
            <p className="text-xs text-slate-400">System configuration (read-only)</p>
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5">
              <h2 className="text-sm font-bold text-white mb-4">News Configuration</h2>
              <SettingRow label="Retention Days" value={data.newsRetentionDays} />
              <SettingRow label="News Per Category" value={data.newsPerCategory} />
              <SettingRow label="Sync Interval (min)" value={data.syncIntervalMinutes} />
              <SettingRow label="Total Categories" value={data.categories.length} />
            </div>

            <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5">
              <h2 className="text-sm font-bold text-white mb-4">Video Configuration</h2>
              <SettingRow label="Video Enabled" value={data.videoEnabled} />
              <SettingRow label="Duration (sec)" value={data.videoDurationSeconds} />
              <SettingRow label="Resolution" value={data.videoResolution} />
              <SettingRow label="Style" value={data.videoStyle} />
              <SettingRow label="Storage" value={data.videoStorage} />
              <SettingRow label="Auto-Delete Days" value={data.videoAutoDeleteDays} />
            </div>

            <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5">
              <h2 className="text-sm font-bold text-white mb-4">RSS Sources</h2>
              <SettingRow label="Total Configured" value={data.rssSourcesCount} />
              <SettingRow label="Active Sources" value={data.activeRssSourcesCount} />
            </div>

            <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5">
              <h2 className="text-sm font-bold text-white mb-4">Categories</h2>
              <div className="flex flex-wrap gap-2">
                {data.categories.map((cat) => (
                  <span key={cat} className="px-2 py-1 rounded-lg text-[11px] bg-teal-500/10 text-teal-400 border border-teal-500/20">
                    {cat}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
