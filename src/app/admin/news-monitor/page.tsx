"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Newspaper, ArrowLeft, RefreshCw, AlertTriangle, Search, ChevronLeft, ChevronRight,
  EyeOff, Trash2, Headphones, ImageIcon,
} from "lucide-react";

interface Article {
  id: string;
  title: string;
  source: string;
  category: string;
  imageUrl: string | null;
  aiImageUrl: string | null;
  audioGenerated: boolean;
  publishedAt: string;
}

interface NewsData {
  articles: Article[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export default function NewsMonitorPage() {
  const [data, setData] = useState<NewsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const fetchData = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({ section: "news", page: String(page), limit: "20" });
    if (search) params.set("q", search);
    fetch(`/api/admin/data?${params}`)
      .then((r) => r.json())
      .then((json) => { setData(json.data); setLoading(false); })
      .catch((e) => { setError(e.message); setLoading(false); });
  }, [page, search]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchData();
  };

  const handleAction = async (action: string, articleId: string) => {
    // Delete is permanent (no soft-delete or undo) and sits next to Hide.
    if (action === "delete-article" && !window.confirm("Permanently delete this article? This cannot be undone.")) {
      return;
    }
    try {
      await fetch("/api/admin/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, params: { articleId } }),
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

  return (
    <div className="min-h-screen bg-slate-900">
      <div className="border-b border-slate-700/50 bg-slate-800/80 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center gap-4">
          <a href="/admin" className="w-8 h-8 rounded-lg flex items-center justify-center border border-slate-600 text-slate-400 hover:text-white transition-colors">
            <ArrowLeft size={16} />
          </a>
          <div>
            <h1 className="text-lg font-bold text-white flex items-center gap-2">
              <Newspaper size={20} className="text-teal-400" /> News Monitor
            </h1>
            <p className="text-xs text-slate-400">Browse and manage news articles</p>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6">
        {error && (
          <div className="flex items-center gap-2 px-4 py-3 rounded-xl mb-6 bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
            <AlertTriangle size={16} /> {error}
          </div>
        )}

        <form onSubmit={handleSearch} className="mb-6 flex gap-3">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search articles..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-sm placeholder:text-slate-500 focus:border-teal-500 focus:outline-none"
            />
          </div>
          <button type="submit" className="px-4 py-2.5 rounded-xl bg-teal-500/10 border border-teal-500/20 text-teal-400 text-sm font-medium hover:bg-teal-500/20 transition-colors">
            Search
          </button>
        </form>

        <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-700/50 text-left">
                  <th className="px-4 py-3 text-slate-400 font-medium text-xs">Title</th>
                  <th className="px-4 py-3 text-slate-400 font-medium text-xs">Category</th>
                  <th className="px-4 py-3 text-slate-400 font-medium text-xs">Source</th>
                  <th className="px-4 py-3 text-slate-400 font-medium text-xs">Published</th>
                  <th className="px-4 py-3 text-slate-400 font-medium text-xs">Image</th>
                  <th className="px-4 py-3 text-slate-400 font-medium text-xs">Audio</th>
                  <th className="px-4 py-3 text-slate-400 font-medium text-xs">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(data?.articles || []).map((article) => (
                  <tr key={article.id} className="border-b border-slate-700/30 hover:bg-slate-700/20">
                    <td className="px-4 py-3 text-white font-medium max-w-[300px] truncate">{article.title}</td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-full text-[11px] bg-teal-500/10 text-teal-400 border border-teal-500/20">
                        {article.category}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-300 text-xs">{article.source}</td>
                    <td className="px-4 py-3 text-slate-400 text-xs">
                      {new Date(article.publishedAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3">
                      {article.aiImageUrl ? (
                        <span className="flex items-center gap-1 text-green-400 text-xs"><ImageIcon size={12} /> Yes</span>
                      ) : (
                        <span className="flex items-center gap-1 text-slate-500 text-xs"><EyeOff size={12} /> No</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {article.audioGenerated ? (
                        <span className="flex items-center gap-1 text-green-400 text-xs"><Headphones size={12} /> Yes</span>
                      ) : (
                        <span className="flex items-center gap-1 text-slate-500 text-xs"><EyeOff size={12} /> No</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button onClick={() => handleAction("hide-article", article.id)}
                          className="p-1.5 rounded-lg bg-slate-700/50 text-slate-400 hover:text-yellow-400 transition-colors" title="Hide">
                          <EyeOff size={14} />
                        </button>
                        <button onClick={() => handleAction("delete-article", article.id)}
                          className="p-1.5 rounded-lg bg-slate-700/50 text-slate-400 hover:text-red-400 transition-colors" title="Delete">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {data && data.totalPages > 1 && (
          <div className="flex items-center justify-between mt-4">
            <p className="text-xs text-slate-400">Page {data.page} of {data.totalPages} ({data.total} articles)</p>
            <div className="flex items-center gap-2">
              <button onClick={() => setPage(Math.max(1, page - 1))} disabled={page === 1}
                className="p-2 rounded-lg border border-slate-700 text-slate-400 hover:text-white disabled:opacity-30 transition-colors">
                <ChevronLeft size={16} />
              </button>
              <button onClick={() => setPage(Math.min(data.totalPages, page + 1))} disabled={page === data.totalPages}
                className="p-2 rounded-lg border border-slate-700 text-slate-400 hover:text-white disabled:opacity-30 transition-colors">
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
