"use client";

import { useEffect, useState } from "react";
import {
  HeartPulse, ArrowLeft, RefreshCw, AlertTriangle, CheckCircle, AlertTriangle as WarnIcon, XCircle,
} from "lucide-react";

interface ServiceHealth {
  score: number;
  status: string;
  details: Record<string, unknown>;
}

interface HealthData {
  overall: { score: number; status: string };
  services: {
    rss: ServiceHealth;
    images: ServiceHealth;
    audio: ServiceHealth;
    database: ServiceHealth;
    cache: ServiceHealth;
  };
}

function StatusIndicator({ score }: { score: number }) {
  if (score >= 80) return <CheckCircle size={16} className="text-green-400" />;
  if (score >= 50) return <WarnIcon size={16} className="text-yellow-400" />;
  return <XCircle size={16} className="text-red-400" />;
}

function HealthCard({ name, score, status }: { name: string; score: number; status: string }) {
  const color = score >= 80 ? "#22c55e" : score >= 50 ? "#eab308" : "#ef4444";
  return (
    <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <StatusIndicator score={score} />
          <span className="text-sm font-medium text-white capitalize">{name}</span>
        </div>
        <span className="text-lg font-bold" style={{ color }}>{score}%</span>
      </div>
      <div className="h-2 rounded-full bg-slate-700/50 overflow-hidden">
        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${score}%`, background: color }} />
      </div>
      <p className="text-[11px] text-slate-400 mt-2 capitalize">Status: {status}</p>
    </div>
  );
}

export default function HealthPage() {
  const [data, setData] = useState<HealthData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch("/api/admin/data?section=health")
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

  const overallColor = data && data.overall.score >= 80 ? "#22c55e" : data && data.overall.score >= 50 ? "#eab308" : "#ef4444";

  return (
    <div className="min-h-screen bg-slate-900">
      <div className="border-b border-slate-700/50 bg-slate-800/80 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center gap-4">
          <a href="/admin" className="w-8 h-8 rounded-lg flex items-center justify-center border border-slate-600 text-slate-400 hover:text-white transition-colors">
            <ArrowLeft size={16} />
          </a>
          <div>
            <h1 className="text-lg font-bold text-white flex items-center gap-2">
              <HeartPulse size={20} className="text-teal-400" /> Health Dashboard
            </h1>
            <p className="text-xs text-slate-400">System health monitoring and diagnostics</p>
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
          <>
            <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-6 mb-6 text-center">
              <p className="text-xs text-slate-400 mb-2 uppercase tracking-wider font-medium">Overall System Health</p>
              <p className="text-5xl font-bold mb-1" style={{ color: overallColor }}>{data.overall.score}%</p>
              <p className="text-sm capitalize" style={{ color: overallColor }}>{data.overall.status}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {Object.entries(data.services).map(([name, service]) => (
                <HealthCard key={name} name={name} score={service.score} status={service.status} />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
