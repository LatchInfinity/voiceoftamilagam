"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Database, ArrowLeft, RefreshCw, AlertTriangle, Trash2, HardDrive, Image as ImageIcon, Headphones,
} from "lucide-react";

interface CacheData {
  ttsCache: { directory: string; fileCount: number; totalSizeBytes: number; totalSizeMB: number };
  imageCache: { directory: string; fileCount: number; totalSizeBytes: number; totalSizeMB: number; dbRecordCount: number };
}

function formatMB(mb: number): string {
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${(mb * 1024).toFixed(0)} KB`;
}

export default function CachePage() {
  const [data, setData] = useState<CacheData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [clearing, setClearing] = useState<string | null>(null);

  const fetchData = useCallback(() => {
    setLoading(true);
    fetch("/api/admin/data?section=cache")
      .then((r) => r.json())
      .then((json) => { setData(json.data); setLoading(false); })
      .catch((e) => { setError(e.message); setLoading(false); });
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleClear = async (cacheType: string) => {
    setClearing(cacheType);
    try {
      await fetch("/api/admin/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clear-cache", params: { type: cacheType } }),
      });
      fetchData();
    } catch { /* ignore */ }
    setClearing(null);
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
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center gap-4">
          <a href="/admin" className="w-8 h-8 rounded-lg flex items-center justify-center border border-slate-600 text-slate-400 hover:text-white transition-colors">
            <ArrowLeft size={16} />
          </a>
          <div>
            <h1 className="text-lg font-bold text-white flex items-center gap-2">
              <Database size={20} className="text-teal-400" /> Cache Dashboard
            </h1>
            <p className="text-xs text-slate-400">Monitor and manage system caches</p>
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
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-lg bg-purple-500/10 flex items-center justify-center">
                  <Headphones size={20} className="text-purple-400" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-white">Audio Cache (TTS)</h2>
                  <p className="text-[11px] text-slate-400">Cached speech audio files</p>
                </div>
              </div>
              <div className="space-y-2 mb-4">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Files</span>
                  <span className="text-white font-medium">{data.ttsCache.fileCount}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Total Size</span>
                  <span className="text-white font-medium">{formatMB(data.ttsCache.totalSizeMB)}</span>
                </div>
              </div>
              <button onClick={() => handleClear("tts")} disabled={clearing === "tts"}
                className="w-full px-3 py-2 rounded-lg text-xs bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                {clearing === "tts" ? <RefreshCw size={12} className="animate-spin" /> : <Trash2 size={12} />}
                Clear Audio Cache
              </button>
            </div>

            <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-lg bg-pink-500/10 flex items-center justify-center">
                  <ImageIcon size={20} className="text-pink-400" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-white">Image Cache</h2>
                  <p className="text-[11px] text-slate-400">AI-generated image files</p>
                </div>
              </div>
              <div className="space-y-2 mb-4">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Files</span>
                  <span className="text-white font-medium">{data.imageCache.fileCount}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">DB Records</span>
                  <span className="text-white font-medium">{data.imageCache.dbRecordCount}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Total Size</span>
                  <span className="text-white font-medium">{formatMB(data.imageCache.totalSizeMB)}</span>
                </div>
              </div>
              <button onClick={() => handleClear("images")} disabled={clearing === "images"}
                className="w-full px-3 py-2 rounded-lg text-xs bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                {clearing === "images" ? <RefreshCw size={12} className="animate-spin" /> : <Trash2 size={12} />}
                Clear Image Cache
              </button>
            </div>

            <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-lg bg-teal-500/10 flex items-center justify-center">
                  <HardDrive size={20} className="text-teal-400" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-white">News Cache Stats</h2>
                  <p className="text-[11px] text-slate-400">Article and RSS cache overview</p>
                </div>
              </div>
              <div className="space-y-2 mb-4">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">TTS Directory</span>
                  <span className="text-white font-medium text-[10px] truncate max-w-[200px]" title={data.ttsCache.directory}>{data.ttsCache.directory.split("/").pop()}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Image Directory</span>
                  <span className="text-white font-medium text-[10px] truncate max-w-[200px]" title={data.imageCache.directory}>{data.imageCache.directory.split("/").pop()}</span>
                </div>
              </div>
              <button onClick={() => handleClear("all")} disabled={clearing === "all"}
                className="w-full px-3 py-2 rounded-lg text-xs bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                {clearing === "all" ? <RefreshCw size={12} className="animate-spin" /> : <Trash2 size={12} />}
                Clear All Caches
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
