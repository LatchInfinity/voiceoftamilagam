"use client";

import { useEffect, useState } from "react";
import {
  DollarSign, ArrowLeft, RefreshCw, AlertTriangle, Mic, Image as ImageIcon, Video,
} from "lucide-react";

interface CostData {
  usage: { audioGenerations: number; imageGenerations: number; videoGenerations: number; totalArticles: number };
  estimatedCosts: { audio: number; images: number; videos: number; total: number };
  rates: { audioPerUnit: number; imagePerUnit: number; videoPerUnit: number };
}

function ProviderBar({ label, value, max, color, icon }: { label: string; value: number; max: number; color: string; icon: React.ReactNode }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-4">
      <div className="flex items-center gap-2 mb-3">
        <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: `${color}18` }}>
          <div style={{ color }}>{icon}</div>
        </div>
        <div>
          <p className="text-sm font-medium text-white">{label}</p>
          <p className="text-[11px] text-slate-400">{value} calls estimated</p>
        </div>
      </div>
      <div className="h-3 rounded-full bg-slate-700/50 overflow-hidden">
        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: color }} />
      </div>
      <p className="text-xs text-slate-400 mt-2">${value.toFixed(2)} estimated cost</p>
    </div>
  );
}

export default function APIUsagePage() {
  const [data, setData] = useState<CostData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch("/api/admin/data?section=costs")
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

  const maxCalls = data ? Math.max(data.usage.audioGenerations, data.usage.imageGenerations, data.usage.videoGenerations, 1) : 1;

  return (
    <div className="min-h-screen bg-slate-900">
      <div className="border-b border-slate-700/50 bg-slate-800/80 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center gap-4">
          <a href="/admin" className="w-8 h-8 rounded-lg flex items-center justify-center border border-slate-600 text-slate-400 hover:text-white transition-colors">
            <ArrowLeft size={16} />
          </a>
          <div>
            <h1 className="text-lg font-bold text-white flex items-center gap-2">
              <DollarSign size={20} className="text-teal-400" /> API Usage Dashboard
            </h1>
            <p className="text-xs text-slate-400">Track API calls and estimated costs per provider</p>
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
            <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-6">
              <h2 className="text-sm font-bold text-white mb-1">Total Estimated Cost</h2>
              <p className="text-3xl font-bold text-teal-400">${data.estimatedCosts.total.toFixed(2)}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <ProviderBar label="ElevenLabs (TTS)" value={data.usage.audioGenerations} max={maxCalls} color="#818cf8" icon={<Mic size={16} />} />
              <ProviderBar label="Sarvam (AI Images)" value={data.usage.imageGenerations} max={maxCalls} color="#f472b6" icon={<ImageIcon size={16} />} />
              <ProviderBar label="OpenAI (Video)" value={data.usage.videoGenerations} max={maxCalls} color="#34d399" icon={<Video size={16} />} />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-4 text-center">
                <p className="text-xs text-slate-400 mb-1">Audio Rate</p>
                <p className="text-lg font-bold text-white">${data.rates.audioPerUnit}/call</p>
              </div>
              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-4 text-center">
                <p className="text-xs text-slate-400 mb-1">Image Rate</p>
                <p className="text-lg font-bold text-white">${data.rates.imagePerUnit}/call</p>
              </div>
              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-4 text-center">
                <p className="text-xs text-slate-400 mb-1">Video Rate</p>
                <p className="text-lg font-bold text-white">${data.rates.videoPerUnit}/call</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
