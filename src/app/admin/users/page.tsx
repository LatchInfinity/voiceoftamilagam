"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Users as UsersIcon, ArrowLeft, RefreshCw, AlertTriangle, User, Search, Ban, Trash2,
  Shield, ShieldOff, MoreVertical, X, Star,
} from "lucide-react";

interface UserData {
  id: string;
  username: string;
  email: string;
  profileImage: string;
  language: string;
  role: string;
  blocked: boolean;
  blockedAt: string | null;
  blockedBy: string | null;
  banReason: string | null;
  points: number;
  level: number;
  lastActiveAt: string | null;
  createdAt: string;
}

interface UsersResponse {
  users: UserData[];
  totalUsers: number;
  blockedUsers: number;
  adminUsers: number;
  activeUsers: number;
}

export default function UsersPage() {
  const [data, setData] = useState<UsersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "blocked" | "admin">("all");
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ type: string; userId: string; username: string } | null>(null);
  const [banReason, setBanReason] = useState("");
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/users");
      const json = await res.json();
      if (json.success) setData(json.data);
      else setError(json.error || "Failed to load users");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Network error");
    }
    setLoading(false);
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const postAction = async (action: string, params: Record<string, unknown>) => {
    setActionLoading(action + String(params.userId || ""));
    try {
      const res = await fetch("/api/admin/users", {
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
    setBanReason("");
    setOpenMenu(null);
  };

  const filteredUsers = (data?.users || []).filter((u) => {
    if (filter === "blocked" && !u.blocked) return false;
    if (filter === "active" && u.blocked) return false;
    if (filter === "admin" && u.role !== "admin") return false;
    if (search) {
      const q = search.toLowerCase();
      return u.username.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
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
              <UsersIcon size={20} className="text-teal-400" /> User Management
            </h1>
            <p className="text-xs text-slate-400">Block, delete, and manage user accounts</p>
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
                <p className="text-3xl font-bold text-white">{data.totalUsers}</p>
                <p className="text-xs text-slate-400 mt-1">Total Users</p>
              </div>
              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5">
                <p className="text-3xl font-bold text-green-400">{data.activeUsers}</p>
                <p className="text-xs text-slate-400 mt-1">Active Users</p>
              </div>
              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5">
                <p className="text-3xl font-bold text-red-400">{data.blockedUsers}</p>
                <p className="text-xs text-slate-400 mt-1">Blocked</p>
              </div>
              <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-5">
                <p className="text-3xl font-bold text-purple-400">{data.adminUsers}</p>
                <p className="text-xs text-slate-400 mt-1">Admins</p>
              </div>
            </div>

            <div className="flex flex-col md:flex-row gap-3 mb-6">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={search} onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by name or email..."
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-slate-800/50 border border-slate-700/50 text-white text-sm placeholder-slate-500 focus:outline-none focus:border-teal-500/50" />
              </div>
              <div className="flex gap-2">
                {(["all", "active", "blocked", "admin"] as const).map((f) => (
                  <button key={f} onClick={() => setFilter(f)}
                    className={`px-3 py-2 rounded-xl text-xs font-medium transition-colors ${filter === f ? "bg-teal-500/20 text-teal-400 border border-teal-500/30" : "bg-slate-800/50 text-slate-400 border border-slate-700/50 hover:text-white"}`}>
                    {f.charAt(0).toUpperCase() + f.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-slate-700/50">
                      <th className="px-5 py-3 text-xs font-semibold text-slate-400 uppercase">User</th>
                      <th className="px-5 py-3 text-xs font-semibold text-slate-400 uppercase">Role</th>
                      <th className="px-5 py-3 text-xs font-semibold text-slate-400 uppercase">Points</th>
                      <th className="px-5 py-3 text-xs font-semibold text-slate-400 uppercase">Status</th>
                      <th className="px-5 py-3 text-xs font-semibold text-slate-400 uppercase">Joined</th>
                      <th className="px-5 py-3 text-xs font-semibold text-slate-400 uppercase text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-700/30">
                    {filteredUsers.length === 0 ? (
                      <tr><td colSpan={6} className="px-5 py-8 text-center text-slate-500 text-sm">No users found</td></tr>
                    ) : filteredUsers.map((u) => (
                      <tr key={u.id} className={`hover:bg-slate-700/20 transition-colors ${u.blocked ? "opacity-60" : ""}`}>
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-lg bg-teal-500/10 flex items-center justify-center overflow-hidden">
                              {u.profileImage ? (
                                <img src={u.profileImage} alt="" className="w-full h-full object-cover" />
                              ) : (
                                <User size={14} className="text-teal-400" />
                              )}
                            </div>
                            <div>
                              <p className="text-sm font-medium text-white">{u.username}</p>
                              <p className="text-[11px] text-slate-400">{u.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                            u.role === "admin" ? "bg-purple-500/10 text-purple-400" : "bg-slate-700/50 text-slate-300"
                          }`}>
                            {u.role === "admin" && <Shield size={10} />}
                            {u.role}
                          </span>
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-1 text-sm text-slate-300">
                            <Star size={12} className="text-yellow-400" />
                            {u.points.toLocaleString()}
                          </div>
                        </td>
                        <td className="px-5 py-3">
                          {u.blocked ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-red-500/10 text-red-400">
                              <Ban size={10} /> Blocked
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-green-500/10 text-green-400">
                              Active
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-400">
                          {new Date(u.createdAt).toLocaleDateString()}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="relative inline-block">
                            <button onClick={() => setOpenMenu(openMenu === u.id ? null : u.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700/50 transition-colors">
                              <MoreVertical size={14} />
                            </button>
                            {openMenu === u.id && (
                              <div className="absolute right-0 top-8 z-50 w-48 rounded-xl bg-slate-800 border border-slate-700/50 shadow-xl py-1">
                                {!u.blocked ? (
                                  <button onClick={() => { setConfirmAction({ type: "block", userId: u.id, username: u.username }); setOpenMenu(null); }}
                                    className="w-full px-4 py-2 text-left text-sm text-yellow-400 hover:bg-slate-700/50 flex items-center gap-2">
                                    <Ban size={14} /> Block User
                                  </button>
                                ) : (
                                  <button onClick={() => postAction("unblock", { userId: u.id })}
                                    className="w-full px-4 py-2 text-left text-sm text-green-400 hover:bg-slate-700/50 flex items-center gap-2">
                                    <ShieldOff size={14} /> Unblock User
                                  </button>
                                )}
                                {u.role !== "admin" && (
                                  <>
                                    <button onClick={() => postAction("update-role", { userId: u.id, role: "admin" })}
                                      className="w-full px-4 py-2 text-left text-sm text-purple-400 hover:bg-slate-700/50 flex items-center gap-2">
                                      <Shield size={14} /> Make Admin
                                    </button>
                                    <button onClick={() => { setConfirmAction({ type: "delete", userId: u.id, username: u.username }); setOpenMenu(null); }}
                                      className="w-full px-4 py-2 text-left text-sm text-red-400 hover:bg-slate-700/50 flex items-center gap-2">
                                      <Trash2 size={14} /> Delete User
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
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

      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setConfirmAction(null)}>
          <div className="w-full max-w-md rounded-2xl bg-slate-800 border border-slate-700/50 shadow-2xl p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white mb-2">
              {confirmAction.type === "block" ? "Block User" : "Delete User"}
            </h3>
            <p className="text-sm text-slate-400 mb-4">
              {confirmAction.type === "block"
                ? `Are you sure you want to block "${confirmAction.username}"? They won't be able to use the app.`
                : `Are you sure you want to permanently delete "${confirmAction.username}"? This cannot be undone.`}
            </p>
            {confirmAction.type === "block" && (
              <input value={banReason} onChange={(e) => setBanReason(e.target.value)}
                placeholder="Reason for ban (optional)"
                className="w-full px-4 py-2.5 rounded-xl bg-slate-700/50 border border-slate-600/50 text-white text-sm placeholder-slate-500 mb-4 focus:outline-none focus:border-red-500/50" />
            )}
            <div className="flex gap-3 justify-end">
              <button onClick={() => setConfirmAction(null)}
                className="px-4 py-2 rounded-xl bg-slate-700/50 text-slate-300 text-sm hover:bg-slate-700 transition-colors">
                Cancel
              </button>
              <button onClick={() => postAction(confirmAction.type, { userId: confirmAction.userId, reason: banReason })}
                disabled={!!actionLoading}
                className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors disabled:opacity-50 ${
                  confirmAction.type === "block"
                    ? "bg-yellow-500/20 text-yellow-400 border border-yellow-500/30 hover:bg-yellow-500/30"
                    : "bg-red-500/20 text-red-400 border border-red-500/30 hover:bg-red-500/30"
                }`}>
                {actionLoading ? "Processing..." : confirmAction.type === "block" ? "Block User" : "Delete User"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
