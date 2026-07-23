"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Image as ImageIcon, ArrowLeft, RefreshCw, AlertTriangle, Filter, ChevronDown,
} from "lucide-react";

interface ImageArticle {
  id: string;
  title: string;
  source: string;
  category: string;
  imageUrl: string | null;
  aiImageUrl: string | null;
  aiImagePrompt: string | null;
  status: string;
  publishedAt: string;
}

interface ImagesData {
  articles: ImageArticle[];
  stats: { total: number; withImage: number; withoutImage: number; successRate: number };
  filter: string;
}

export default function AIImagesPage() {
  const [data, setData] = useState<ImagesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const fetchData = useCallback(() => {
    setLoading(true);
    fetch(`/api/admin/data?section=images&filter=${filter}`)
      .then((r) => r.json())
      .then((json) => { setData(json.data); setLoading(false); })
      .catch((e) => { setError(e.message); setLoading(false); });
  }, [filter]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleRegenerate = async (articleId: string) => {
    try {
      await fetch("/api/admin/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "regenerate-image", params: { articleId } }),
      });
      fetchData();
    } catch { /* ignore */ }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900">
        <RefreshCw size={24} className="animate-spin text-teal-400" />
      </div>
    );
  }

  const filters = [
    { key: "all", label: "All" },
    { key: "success", label: "Success" },
    { key: "failed", label: "Failed" },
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
              <ImageIcon size={20} className="text-teal-400" /> AI Image Monitor
            </h1>
            <p className="text-xs text-slate-400">Monitor AI-generated images for articles</p>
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
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-4 text-center">
                <p className="text-2xl font-bold text-white">{data.stats.total}</p>
                <p className="text-xs text-slate-400">Total Articles</p>
              </div>
              <div className="rounded-xl border border-green-500/20 bg-green-500/5 p-4 text-center">
                <p className="text-2xl font-bold text-green-400">{data.stats.withImage}</p>
                <p className="text-xs text-slate-400">With Image</p>
              </div>
              <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-4 text-center">
                <p className="text-2xl font-bold text-red-400">{data.stats.withoutImage}</p>
                <p className="text-xs text-slate-400">Without Image</p>
              </div>
              <div className="rounded-xl border border-teal-500/20 bg-teal-500/5 p-4 text-center">
                <p className="text-2xl font-bold text-teal-400">{data.stats.successRate}%</p>
                <p className="text-xs text-slate-400">Success Rate</p>
              </div>
            </div>

            <div className="flex items-center gap-2 mb-6">
              <Filter size={14} className="text-slate-400" />
              {filters.map((f) => (
                <button key={f.key} onClick={() => setFilter(f.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    filter === f.key
                      ? "bg-teal-500/20 text-teal-400 border border-teal-500/30"
                      : "bg-slate-800/50 text-slate-400 border border-slate-700/50 hover:text-white"
                  }`}>
                  {f.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.articles.map((article) => (
                <div key={article.id} className="rounded-xl border border-slate-700/50 bg-slate-800/50 overflow-hidden hover:border-slate-600 transition-colors">
                  <div className="relative h-40 bg-slate-800 flex items-center justify-center">
                    {(article.aiImageUrl || article.imageUrl) ? (
                      <img src={article.aiImageUrl || article.imageUrl || ""} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <ImageIcon size={32} className="text-slate-600" />
                    )}
                    <span className={`absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-medium ${
                      article.status === "success" ? "bg-green-500/20 text-green-400 border border-green-500/30" : "bg-red-500/20 text-red-400 border border-red-500/30"
                    }`}>
                      {article.status}
                    </span>
                  </div>
                  <div className="p-3">
                    <p className="text-white text-sm font-medium line-clamp-2 mb-2">{article.title}</p>
                    <span className="px-2 py-0.5 rounded-full text-[10px] bg-teal-500/10 text-teal-400 border border-teal-500/20">
                      {article.category}
                    </span>
                    {article.aiImagePrompt && (
                      <button onClick={() => setExpandedId(expandedId === article.id ? null : article.id)}
                        className="mt-2 flex items-center gap-1 text-[11px] text-slate-400 hover:text-teal-400 transition-colors">
                        <ChevronDown size={12} className={`transition-transform ${expandedId === article.id ? "rotate-180" : ""}`} />
                        {expandedId === article.id ? "Hide prompt" : "View prompt"}
                      </button>
                    )}
                    {expandedId === article.id && article.aiImagePrompt && (
                      <p className="mt-2 text-[11px] text-slate-400 bg-slate-900/50 rounded-lg p-2 leading-relaxed">
                        {article.aiImagePrompt}
                      </p>
                    )}
                    <button onClick={() => handleRegenerate(article.id)}
                      className="mt-3 w-full px-3 py-1.5 rounded-lg text-[11px] bg-teal-500/10 text-teal-400 border border-teal-500/20 hover:bg-teal-500/20 transition-colors">
                      Regenerate
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
