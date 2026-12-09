"use client";

import { useState } from "react";
import {
  Archive, ArrowLeft, AlertTriangle, Database, Image as ImageIcon, Headphones, CheckCircle, RefreshCw,
} from "lucide-react";

interface BackupResult {
  status: string;
  message: string;
}

export default function BackupPage() {
  const [backupResults, setBackupResults] = useState<Record<string, BackupResult>>({});
  const [backing, setBacking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleBackup = async (backupType: string) => {
    setBacking(backupType);
    setError(null);
    try {
      const res = await fetch("/api/admin/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: `backup-${backupType}`, params: {} }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setBackupResults((prev) => ({ ...prev, [backupType]: { status: "error", message: data.error || `Backup failed (HTTP ${res.status})` } }));
      } else {
        const detail = data.data ?? {};
        const message = detail.backupPath ? `Saved to ${detail.backupPath}` : detail.message || "Backup completed";
        setBackupResults((prev) => ({ ...prev, [backupType]: { status: "success", message } }));
      }
    } catch {
      setBackupResults((prev) => ({ ...prev, [backupType]: { status: "error", message: "Backup failed" } }));
    } finally {
      setBacking(null);
    }
  };

  const backups = [
    { key: "db", label: "Database Backup", desc: "Export SQLite database", icon: <Database size={20} className="text-blue-400" />, color: "blue" },
    { key: "images", label: "Images Backup", desc: "Export AI-generated images", icon: <ImageIcon size={20} className="text-pink-400" />, color: "pink" },
    { key: "audio", label: "Audio Cache Backup", desc: "Export TTS audio files", icon: <Headphones size={20} className="text-purple-400" />, color: "purple" },
  ];

  return (
    <div className="min-h-screen bg-slate-900">
      <div className="border-b border-slate-700/50 bg-slate-800/80 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center gap-4">
          <a href="/admin" className="w-8 h-8 rounded-lg flex items-center justify-center border border-slate-600 text-slate-400 hover:text-white transition-colors">
            <ArrowLeft size={16} />
          </a>
          <div>
            <h1 className="text-lg font-bold text-white flex items-center gap-2">
              <Archive size={20} className="text-teal-400" /> Backup
            </h1>
            <p className="text-xs text-slate-400">Export and backup system data</p>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6">
        {error && (
          <div className="flex items-center gap-2 px-4 py-3 rounded-xl mb-6 bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
            <AlertTriangle size={16} /> {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {backups.map((b) => {
            const result = backupResults[b.key];
            return (
              <div key={b.key} className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-6">
                <div className="flex items-center gap-3 mb-4">
                  <div className={`w-12 h-12 rounded-xl bg-${b.color}-500/10 flex items-center justify-center`}>
                    {b.icon}
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-white">{b.label}</h2>
                    <p className="text-[11px] text-slate-400">{b.desc}</p>
                  </div>
                </div>

                <div className="text-xs text-slate-400 mb-4">
                  <p>Last backup: {result ? "Just now" : "No backup yet"}</p>
                </div>

                {result && (
                  <div className={`flex items-center gap-2 px-3 py-2 rounded-lg mb-4 text-xs ${
                    result.status === "success" ? "bg-green-500/10 text-green-400" : "bg-red-500/10 text-red-400"
                  }`}>
                    {result.status === "success" ? <CheckCircle size={12} /> : <AlertTriangle size={12} />}
                    {result.message}
                  </div>
                )}

                <button onClick={() => handleBackup(b.key)} disabled={backing === b.key}
                  className="w-full px-4 py-2.5 rounded-xl bg-teal-500/10 border border-teal-500/20 text-teal-400 text-sm font-medium hover:bg-teal-500/20 transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                  {backing === b.key ? (
                    <><RefreshCw size={14} className="animate-spin" /> Backing up...</>
                  ) : (
                    <><Archive size={14} /> Start Backup</>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
