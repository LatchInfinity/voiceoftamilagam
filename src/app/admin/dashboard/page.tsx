"use client";

import { useEffect, useState } from "react";
import {
  Newspaper, Database, Rss, Image as ImageIcon, Headphones,
  BarChart3, Clock, HardDrive, ArrowLeft, RefreshCw, AlertTriangle,
  Play, Share2, Bookmark, Heart, Users, MailCheck, Activity, BookOpen, MessageSquare,
} from "lucide-react";

interface DashboardData {
  todayArticles: number;
  totalArticles: number;
  rssSourcesActive: number;
  rssSourcesFailed: number;
  todayImages: number;
  failedImages: number;
  todayAudio: number;
  cachedAudio: number;
  totalPlays: number;
  totalShares: number;
  totalSaves: number;
  totalReactions: number;
  totalComments: number;
  totalUsers: number;
  verifiedEmails: number;
  activeUsers: number;
  totalNews: number;
  savedArticlesCount: number;
  readingHistoryCount: number;
  reactionsCount: number;
  lastSync: string | null;
  dbSize: number;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
}

function StatCard({ icon, label, value, color }: {
  icon: React.ReactNode; label: string; value: string | number; color: string;
}) {
  return (
    <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-4 flex items-center gap-3">
      <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ background: `${color}18` }}>
        <div style={{ color }}>{icon}</div>
      </div>
      <div>
        <p className="text-[11px] font-medium tracking-wide uppercase text-slate-400">{label}</p>
        <p className="text-xl font-bold text-white">{value}</p>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/data?section=dashboard")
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
          <a href="/admin" className="w-8 h-8 rounded-lg flex items-center justify-center border border-slate-600 text-slate-400 hover:text-white hover:border-teal-500 transition-colors">
            <ArrowLeft size={16} />
          </a>
          <div>
            <h1 className="text-lg font-bold text-white flex items-center gap-2">
              <BarChart3 size={20} className="text-teal-400" />
              Dashboard
            </h1>
            <p className="text-xs text-slate-400">System overview and key metrics</p>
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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard icon={<Users size={20} />} label="Total Users" value={data.totalUsers} color="#38bdf8" />
            <StatCard icon={<MailCheck size={20} />} label="Verified Emails" value={data.verifiedEmails} color="#22c55e" />
            <StatCard icon={<Activity size={20} />} label="Active Users" value={data.activeUsers} color="#fb7185" />
            <StatCard icon={<Database size={20} />} label="Total News" value={data.totalNews || data.totalArticles} color="#818cf8" />
            <StatCard icon={<Newspaper size={20} />} label="Today's Articles" value={data.todayArticles} color="#2dd4bf" />
            <StatCard icon={<Database size={20} />} label="Total Articles" value={data.totalArticles} color="#818cf8" />
            <StatCard icon={<Rss size={20} />} label="RSS Active/Failed" value={`${data.rssSourcesActive} / ${data.rssSourcesFailed}`} color="#f59e0b" />
            <StatCard icon={<ImageIcon size={20} />} label="AI Images Gen/Failed" value={`${data.todayImages} / ${data.failedImages}`} color="#f472b6" />
            <StatCard icon={<Headphones size={20} />} label="Audio Gen/Cached" value={`${data.todayAudio} / ${data.cachedAudio}`} color="#34d399" />
            <StatCard icon={<Play size={20} />} label="Total Plays" value={data.totalPlays} color="#60a5fa" />
            <StatCard icon={<Share2 size={20} />} label="Total Shares" value={data.totalShares} color="#a78bfa" />
            <StatCard icon={<Bookmark size={20} />} label="Saved Articles" value={data.savedArticlesCount || data.totalSaves} color="#fbbf24" />
            <StatCard icon={<BookOpen size={20} />} label="Reading History" value={data.readingHistoryCount} color="#14b8a6" />
            <StatCard icon={<MessageSquare size={20} />} label="Comments" value={data.totalComments} color="#c084fc" />
            <StatCard icon={<Heart size={20} />} label="Reactions" value={data.reactionsCount || data.totalReactions} color="#f87171" />
            <StatCard icon={<Clock size={20} />} label="Last Sync" value={data.lastSync ? new Date(data.lastSync).toLocaleString() : "Never"} color="#2dd4bf" />
            <StatCard icon={<HardDrive size={20} />} label="DB Size" value={formatBytes(data.dbSize)} color="#94a3b8" />
          </div>
        )}
      </div>
    </div>
  );
}
