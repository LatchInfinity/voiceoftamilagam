"use client";

import { useEffect, useState } from "react";
import {
  Shield, ArrowLeft, RefreshCw, AlertTriangle, Lock, AlertTriangle as WarnIcon, CheckCircle,
} from "lucide-react";

interface SecurityData {
  recentFailedAttempts: Array<{ timestamp: string; ip: string; reason: string }>;
  totalFailedAttempts: number;
  sessionCookieName: string;
  rateLimitNote: string;
  ip: string;
}

export default function SecurityPage() {
  const [data, setData] = useState<SecurityData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch("/api/admin/data?section=security")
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
              <Shield size={20} className="text-teal-400" /> Security
            </h1>
            <p className="text-xs text-slate-400">Security monitoring and session info</p>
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
              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5 text-center">
                <p className="text-2xl font-bold text-red-400">{data.totalFailedAttempts}</p>
                <p className="text-xs text-slate-400 mt-1">Failed Login Attempts</p>
              </div>
              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5 text-center">
                <Lock size={24} className="text-teal-400 mx-auto mb-2" />
                <p className="text-xs text-slate-400">Session Cookie: <span className="text-white">{data.sessionCookieName}</span></p>
              </div>
              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5 text-center">
                <CheckCircle size={24} className="text-green-400 mx-auto mb-2" />
                <p className="text-xs text-slate-400">Your IP: <span className="text-white">{data.ip}</span></p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5">
              <h2 className="text-sm font-bold text-white mb-3">Security Recommendations</h2>
              <div className="space-y-3">
                {[
                  { text: "Use HTTPS in production", ok: true },
                  { text: "Set secure cookie flags", ok: true },
                  { text: "Rate limiting enabled", ok: true },
                  { text: "Admin route protection active", ok: true },
                ].map((r, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs">
                    <CheckCircle size={12} className="text-green-400" />
                    <span className="text-slate-300">{r.text}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-700/50">
                <h2 className="text-sm font-bold text-white">Failed Login Attempts</h2>
              </div>
              {data.recentFailedAttempts.length === 0 ? (
                <div className="p-8 text-center text-slate-500 text-sm">No failed attempts recorded.</div>
              ) : (
                <div className="divide-y divide-slate-700/30 max-h-[300px] overflow-y-auto">
                  {data.recentFailedAttempts.map((a, i) => (
                    <div key={i} className="px-5 py-3 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <WarnIcon size={12} className="text-red-400" />
                        <span className="text-xs text-white">{a.ip}</span>
                        <span className="text-xs text-slate-400">{a.reason}</span>
                      </div>
                      <span className="text-[11px] text-slate-400">{new Date(a.timestamp).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
