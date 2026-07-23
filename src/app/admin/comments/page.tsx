"use client";

import { useEffect, useState, useCallback } from "react";
import {
  MessageSquare, ArrowLeft, RefreshCw, AlertTriangle, Search, Trash2,
  Flag, FlagOff, RotateCcw, MoreVertical, X, Heart,
} from "lucide-react";

interface CommentData {
  id: string;
  newsId: string;
  userId: string | null;
  username: string;
  avatar: string;
  text: string;
  parentId: string | null;
  likes: number;
  likedBy: string[];
  status: string;
  flagged: boolean;
  flagReason: string | null;
  createdAt: string;
  updatedAt: string;
}

interface CommentsResponse {
  comments: CommentData[];
  total: number;
  totalComments: number;
  activeComments: number;
  flaggedComments: number;
  deletedComments: number;
  page: number;
  limit: number;
}

export default function CommentsPage() {
  const [data, setData] = useState<CommentsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "flagged" | "deleted">("all");
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ type: string; commentId: string; text: string } | null>(null);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ section: "comments", page: String(page), limit: "50" });
      if (statusFilter !== "all") params.set("status", statusFilter);
      const res = await fetch(`/api/admin/comments?${params}`);
      const json = await res.json();
      if (json.success) setData(json.data);
      else setError(json.error || "Failed to load comments");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Network error");
    }
    setLoading(false);
  }, [page, statusFilter]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const postAction = async (action: string, params: Record<string, unknown>) => {
    setActionLoading(action + String(params.commentId || ""));
    try {
      const res = await fetch("/api/admin/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, params }),
      });
      const json = await res.json();
      if (!json.success) setError(json.error || "Action failed");
      await fetchData();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Network error");
    }
    setActionLoading(null);
    setConfirmAction(null);
    setOpenMenu(null);
  };

  const filteredComments = (data?.comments || []).filter((c) => {
    if (search) {
      const q = search.toLowerCase();
      return c.username.toLowerCase().includes(q) || c.text.toLowerCase().includes(q) || c.newsId.toLowerCase().includes(q);
    }
    return true;
  });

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
          <div className="flex-1">
            <h1 className="text-lg font-bold text-white flex items-center gap-2">
              <MessageSquare size={20} className="text-teal-400" /> Comment Moderation
            </h1>
            <p className="text-xs text-slate-400">Review, flag, and moderate user comments</p>
          </div>
          <button onClick={fetchData} className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-700/50 text-slate-300 text-sm hover:bg-slate-700 transition-colors">
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6">
        {error && (
          <div className="flex items-center gap-2 px-4 py-3 rounded-xl mb-6 bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
            <AlertTriangle size={16} /> {error}
            <button onClick={() => setError(null)} className="ml-auto"><X size={14} /></button>
          </div>
        )}

        {data && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5">
                <p className="text-3xl font-bold text-white">{data.totalComments}</p>
                <p className="text-xs text-slate-400 mt-1">Total Comments</p>
              </div>
              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5">
                <p className="text-3xl font-bold text-green-400">{data.activeComments}</p>
                <p className="text-xs text-slate-400 mt-1">Active</p>
              </div>
              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5">
                <p className="text-3xl font-bold text-yellow-400">{data.flaggedComments}</p>
                <p className="text-xs text-slate-400 mt-1">Flagged</p>
              </div>
              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5">
                <p className="text-3xl font-bold text-red-400">{data.deletedComments}</p>
                <p className="text-xs text-slate-400 mt-1">Deleted</p>
              </div>
            </div>

            <div className="flex flex-col md:flex-row gap-3 mb-6">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={search} onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search comments, users, or news ID..."
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-slate-800/50 border border-slate-700/50 text-white text-sm placeholder-slate-500 focus:outline-none focus:border-teal-500/50" />
              </div>
              <div className="flex gap-2">
                {(["all", "active", "flagged", "deleted"] as const).map((f) => (
                  <button key={f} onClick={() => { setStatusFilter(f); setPage(1); }}
                    className={`px-3 py-2 rounded-xl text-xs font-medium transition-colors ${statusFilter === f ? "bg-teal-500/20 text-teal-400 border border-teal-500/30" : "bg-slate-800/50 text-slate-400 border border-slate-700/50 hover:text-white"}`}>
                    {f.charAt(0).toUpperCase() + f.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            {data.flaggedComments > 0 && (
              <button onClick={() => postAction("delete-all-flagged", {})}
                className="mb-4 flex items-center gap-2 px-4 py-2 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm hover:bg-red-500/20 transition-colors">
                <Trash2 size={14} /> Delete All Flagged ({data.flaggedComments})
              </button>
            )}

            <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 overflow-hidden">
              {filteredComments.length === 0 ? (
                <div className="p-12 text-center text-slate-500 text-sm">No comments found</div>
              ) : (
                <div className="divide-y divide-slate-700/30">
                  {filteredComments.map((c) => (
                    <div key={c.id} className={`px-5 py-4 hover:bg-slate-700/20 transition-colors ${c.status === "deleted" ? "opacity-40" : ""} ${c.flagged ? "border-l-2 border-l-yellow-500" : ""}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-sm font-medium text-white">{c.username}</span>
                            <span className="text-[11px] text-slate-500">on</span>
                            <span className="text-[11px] text-teal-400 font-mono">{c.newsId.slice(0, 16)}...</span>
                            {c.parentId && (
                              <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-700/50 text-slate-400">reply</span>
                            )}
                            {c.status === "deleted" && (
                              <span className="text-[11px] px-1.5 py-0.5 rounded bg-red-500/10 text-red-400">deleted</span>
                            )}
                            {c.flagged && (
                              <span className="text-[11px] px-1.5 py-0.5 rounded bg-yellow-500/10 text-yellow-400 flex items-center gap-1">
                                <Flag size={10} /> flagged
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-slate-300 mb-2 line-clamp-2">{c.text}</p>
                          <div className="flex items-center gap-4 text-[11px] text-slate-500">
                            <span className="flex items-center gap-1"><Heart size={10} /> {c.likes}</span>
                            <span>{new Date(c.createdAt).toLocaleString()}</span>
                            {c.flagReason && <span className="text-yellow-400">Reason: {c.flagReason}</span>}
                          </div>
                        </div>

                        <div className="relative">
                          <button onClick={() => setOpenMenu(openMenu === c.id ? null : c.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700/50 transition-colors">
                            <MoreVertical size={14} />
                          </button>
                          {openMenu === c.id && (
                            <div className="absolute right-0 top-8 z-50 w-52 rounded-xl bg-slate-800 border border-slate-700/50 shadow-xl py-1">
                              {c.status === "active" && (
                                <>
                                  <button onClick={() => { setConfirmAction({ type: "delete", commentId: c.id, text: c.text }); setOpenMenu(null); }}
                                    className="w-full px-4 py-2 text-left text-sm text-red-400 hover:bg-slate-700/50 flex items-center gap-2">
                                    <Trash2 size={14} /> Delete Comment
                                  </button>
                                  {!c.flagged ? (
                                    <button onClick={() => postAction("flag", { commentId: c.id, reason: "Flagged by admin" })}
                                      className="w-full px-4 py-2 text-left text-sm text-yellow-400 hover:bg-slate-700/50 flex items-center gap-2">
                                      <Flag size={14} /> Flag Comment
                                    </button>
                                  ) : (
                                    <button onClick={() => postAction("unflag", { commentId: c.id })}
                                      className="w-full px-4 py-2 text-left text-sm text-green-400 hover:bg-slate-700/50 flex items-center gap-2">
                                      <FlagOff size={14} /> Unflag Comment
                                    </button>
                                  )}
                                </>
                              )}
                              {c.status === "deleted" && (
                                <button onClick={() => postAction("restore", { commentId: c.id })}
                                  className="w-full px-4 py-2 text-left text-sm text-green-400 hover:bg-slate-700/50 flex items-center gap-2">
                                  <RotateCcw size={14} /> Restore Comment
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {data.total > data.limit && (
              <div className="flex items-center justify-center gap-3 mt-6">
                <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}
                  className="px-4 py-2 rounded-xl bg-slate-800/50 border border-slate-700/50 text-slate-300 text-sm disabled:opacity-50 hover:bg-slate-700/50 transition-colors">
                  Previous
                </button>
                <span className="text-sm text-slate-400">Page {page} of {Math.ceil(data.total / data.limit)}</span>
                <button onClick={() => setPage((p) => p + 1)} disabled={page >= Math.ceil(data.total / data.limit)}
                  className="px-4 py-2 rounded-xl bg-slate-800/50 border border-slate-700/50 text-slate-300 text-sm disabled:opacity-50 hover:bg-slate-700/50 transition-colors">
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setConfirmAction(null)}>
          <div className="w-full max-w-md rounded-2xl bg-slate-800 border border-slate-700/50 shadow-2xl p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white mb-2">Delete Comment</h3>
            <p className="text-sm text-slate-400 mb-2">Are you sure you want to delete this comment?</p>
            <div className="px-3 py-2 rounded-lg bg-slate-700/30 mb-4">
              <p className="text-xs text-slate-300 line-clamp-3">&quot;{confirmAction.text}&quot;</p>
            </div>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setConfirmAction(null)}
                className="px-4 py-2 rounded-xl bg-slate-700/50 text-slate-300 text-sm hover:bg-slate-700 transition-colors">
                Cancel
              </button>
              <button onClick={() => postAction("delete", { commentId: confirmAction.commentId })}
                disabled={!!actionLoading}
                className="px-4 py-2 rounded-xl text-sm font-medium bg-red-500/20 text-red-400 border border-red-500/30 hover:bg-red-500/30 transition-colors disabled:opacity-50">
                {actionLoading ? "Deleting..." : "Delete Comment"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
