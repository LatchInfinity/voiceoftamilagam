"use client";

import { useEffect, useState } from "react";
import {
  ListOrdered, ArrowLeft, RefreshCw, AlertTriangle,
} from "lucide-react";

interface QueueData {
  pendingImages: number;
  pendingAudio: number;
  pendingVideo: number;
  generatingVideo: number;
  failedVideo: number;
  completedVideo: number;
}

function ProgressBar({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div className="mb-3">
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs text-slate-400">{label}</span>
        <span className="text-xs text-white font-medium">{value}</span>
      </div>
      <div className="h-2 rounded-full bg-slate-700/50 overflow-hidden">
        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  );
}

export default function QueuePage() {
  const [data, setData] = useState<QueueData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch("/api/admin/data?section=queue")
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

  const maxQueue = data ? Math.max(data.pendingImages, data.pendingAudio, data.pendingVideo, data.completedVideo, 1) : 1;

  return (
    <div className="min-h-screen bg-slate-900">
      <div className="border-b border-slate-700/50 bg-slate-800/80 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center gap-4">
          <a href="/admin" className="w-8 h-8 rounded-lg flex items-center justify-center border border-slate-600 text-slate-400 hover:text-white transition-colors">
            <ArrowLeft size={16} />
          </a>
          <div>
            <h1 className="text-lg font-bold text-white flex items-center gap-2">
              <ListOrdered size={20} className="text-teal-400" /> Queue Dashboard
            </h1>
            <p className="text-xs text-slate-400">Processing queue status and progress</p>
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
            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-xl border border-yellow-500/20 bg-yellow-500/5 p-4 text-center">
                <p className="text-2xl font-bold text-yellow-400">{data.pendingImages}</p>
                <p className="text-xs text-slate-400">Pending Images</p>
              </div>
              <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-4 text-center">
                <p className="text-2xl font-bold text-blue-400">{data.pendingAudio}</p>
                <p className="text-xs text-slate-400">Pending Audio</p>
              </div>
              <div className="rounded-xl border border-orange-500/20 bg-orange-500/5 p-4 text-center">
                <p className="text-2xl font-bold text-orange-400">{data.pendingVideo}</p>
                <p className="text-xs text-slate-400">Pending Video</p>
              </div>
              <div className="rounded-xl border border-green-500/20 bg-green-500/5 p-4 text-center">
                <p className="text-2xl font-bold text-green-400">{data.completedVideo}</p>
                <p className="text-xs text-slate-400">Completed Video</p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5">
              <h2 className="text-sm font-bold text-white mb-4">Queue Progress</h2>
              <ProgressBar label="Pending Images" value={data.pendingImages} max={maxQueue} color="#eab308" />
              <ProgressBar label="Pending Audio" value={data.pendingAudio} max={maxQueue} color="#3b82f6" />
              <ProgressBar label="Pending Video" value={data.pendingVideo} max={maxQueue} color="#f97316" />
              <ProgressBar label="Generating Video" value={data.generatingVideo} max={maxQueue} color="#8b5cf6" />
              <ProgressBar label="Failed Video" value={data.failedVideo} max={maxQueue} color="#ef4444" />
              <ProgressBar label="Completed Video" value={data.completedVideo} max={maxQueue} color="#22c55e" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
