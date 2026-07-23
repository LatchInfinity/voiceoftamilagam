"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Headphones, ArrowLeft, RefreshCw, AlertTriangle, Play,
} from "lucide-react";

interface TTSArticle {
  id: string;
  title: string;
  source: string;
  category: string;
  audioGenerated: boolean;
  playsCount: number;
  publishedAt: string;
}

interface TTSData {
  articles: TTSArticle[];
  stats: { totalAudio: number; totalPlays: number };
}

export default function TTSMonitorPage() {
  const [data, setData] = useState<TTSData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(() => {
    setLoading(true);
    fetch("/api/admin/data?section=tts")
      .then((r) => r.json())
      .then((json) => { setData(json.data); setLoading(false); })
      .catch((e) => { setError(e.message); setLoading(false); });
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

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
              <Headphones size={20} className="text-teal-400" /> TTS Monitor
            </h1>
            <p className="text-xs text-slate-400">Text-to-speech generation status</p>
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
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-4 text-center">
                <p className="text-2xl font-bold text-white">{data.stats.totalAudio}</p>
                <p className="text-xs text-slate-400">Total Audio Generated</p>
              </div>
              <div className="rounded-xl border border-teal-500/20 bg-teal-500/5 p-4 text-center">
                <p className="text-2xl font-bold text-teal-400">{data.stats.totalPlays}</p>
                <p className="text-xs text-slate-400">Total Plays</p>
              </div>
              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-4 text-center">
                <p className="text-2xl font-bold text-white">{data.articles.length}</p>
                <p className="text-xs text-slate-400">Articles with Audio</p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-700/50 text-left">
                      <th className="px-4 py-3 text-slate-400 font-medium text-xs">Title</th>
                      <th className="px-4 py-3 text-slate-400 font-medium text-xs">Source</th>
                      <th className="px-4 py-3 text-slate-400 font-medium text-xs">Category</th>
                      <th className="px-4 py-3 text-slate-400 font-medium text-xs">Audio</th>
                      <th className="px-4 py-3 text-slate-400 font-medium text-xs">Plays</th>
                      <th className="px-4 py-3 text-slate-400 font-medium text-xs">Published</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.articles.map((article) => (
                      <tr key={article.id} className="border-b border-slate-700/30 hover:bg-slate-700/20">
                        <td className="px-4 py-3 text-white font-medium max-w-[300px] truncate">{article.title}</td>
                        <td className="px-4 py-3 text-slate-300 text-xs">{article.source}</td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded-full text-[11px] bg-teal-500/10 text-teal-400 border border-teal-500/20">
                            {article.category}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className="flex items-center gap-1 text-green-400 text-xs">
                            <Play size={12} /> Generated
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-300 text-xs">{article.playsCount}</td>
                        <td className="px-4 py-3 text-slate-400 text-xs">
                          {new Date(article.publishedAt).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
