"use client";

import { useEffect, useState } from "react";
import {
  DollarSign, ArrowLeft, RefreshCw, AlertTriangle, TrendingUp,
} from "lucide-react";

interface CostData {
  usage: { audioGenerations: number; imageGenerations: number; videoGenerations: number; totalArticles: number };
  estimatedCosts: { audio: number; images: number; videos: number; total: number };
  rates: { audioPerUnit: number; imagePerUnit: number; videoPerUnit: number };
}

export default function CostsPage() {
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

  return (
    <div className="min-h-screen bg-slate-900">
      <div className="border-b border-slate-700/50 bg-slate-800/80 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center gap-4">
          <a href="/admin" className="w-8 h-8 rounded-lg flex items-center justify-center border border-slate-600 text-slate-400 hover:text-white transition-colors">
            <ArrowLeft size={16} />
          </a>
          <div>
            <h1 className="text-lg font-bold text-white flex items-center gap-2">
              <DollarSign size={20} className="text-teal-400" /> AI Cost Dashboard
            </h1>
            <p className="text-xs text-slate-400">Cost breakdown and spending analysis</p>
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
              <div className="rounded-xl border border-teal-500/20 bg-teal-500/5 p-5">
                <p className="text-xs text-slate-400 mb-1">Today</p>
                <p className="text-2xl font-bold text-teal-400">${data.estimatedCosts.total.toFixed(2)}</p>
              </div>
              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5">
                <p className="text-xs text-slate-400 mb-1">This Week (est.)</p>
                <p className="text-2xl font-bold text-white">${(data.estimatedCosts.total * 7).toFixed(2)}</p>
              </div>
              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5">
                <p className="text-xs text-slate-400 mb-1">This Month (est.)</p>
                <p className="text-2xl font-bold text-white">${(data.estimatedCosts.total * 30).toFixed(2)}</p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5">
              <h2 className="text-sm font-bold text-white mb-4 flex items-center gap-2">
                <TrendingUp size={16} className="text-teal-400" /> Per-Provider Breakdown
              </h2>
              <div className="space-y-4">
                {[
                  { label: "ElevenLabs (TTS)", cost: data.estimatedCosts.audio, calls: data.usage.audioGenerations, color: "#818cf8" },
                  { label: "Sarvam (AI Images)", cost: data.estimatedCosts.images, calls: data.usage.imageGenerations, color: "#f472b6" },
                  { label: "OpenAI (Video)", cost: data.estimatedCosts.videos, calls: data.usage.videoGenerations, color: "#34d399" },
                ].map((p) => (
                  <div key={p.label}>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs text-slate-300">{p.label}</span>
                      <span className="text-xs text-white font-medium">${p.cost.toFixed(2)} ({p.calls} calls)</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-700/50 overflow-hidden">
                      <div className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${data.estimatedCosts.total > 0 ? (p.cost / data.estimatedCosts.total) * 100 : 0}%`, background: p.color }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5">
              <h2 className="text-sm font-bold text-white mb-3">Average Cost per Article</h2>
              <p className="text-2xl font-bold text-teal-400">
                ${data.usage.totalArticles > 0 ? (data.estimatedCosts.total / data.usage.totalArticles).toFixed(3) : "0.000"}
              </p>
              <p className="text-xs text-slate-400 mt-1">Based on {data.usage.totalArticles} total articles</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
