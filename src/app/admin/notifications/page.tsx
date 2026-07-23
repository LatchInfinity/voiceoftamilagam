"use client";

import { useState } from "react";
import {
  Bell, ArrowLeft, CheckCircle, AlertTriangle, Clock, Info,
} from "lucide-react";

interface Notification {
  id: string;
  type: "success" | "warning" | "info" | "error";
  title: string;
  message: string;
  timestamp: string;
}

const MOCK_NOTIFICATIONS: Notification[] = [
  { id: "1", type: "success", title: "System Operational", message: "All services are running normally.", timestamp: new Date().toISOString() },
  { id: "2", type: "success", title: "Last Sync Completed", message: "Feed synchronization finished successfully.", timestamp: new Date(Date.now() - 300000).toISOString() },
  { id: "3", type: "info", title: "Database Healthy", message: "Integrity check passed. No issues found.", timestamp: new Date(Date.now() - 600000).toISOString() },
  { id: "4", type: "warning", title: "Cache Usage", message: "TTS cache is growing. Consider clearing old files.", timestamp: new Date(Date.now() - 900000).toISOString() },
  { id: "5", type: "info", title: "New Features", message: "AI video generation is now available.", timestamp: new Date(Date.now() - 1200000).toISOString() },
];

function NotificationIcon({ type }: { type: string }) {
  switch (type) {
    case "success": return <CheckCircle size={16} className="text-green-400" />;
    case "warning": return <AlertTriangle size={16} className="text-yellow-400" />;
    case "error": return <AlertTriangle size={16} className="text-red-400" />;
    default: return <Info size={16} className="text-blue-400" />;
  }
}

export default function NotificationsPage() {
  const [notifications] = useState<Notification[]>(MOCK_NOTIFICATIONS);

  return (
    <div className="min-h-screen bg-slate-900">
      <div className="border-b border-slate-700/50 bg-slate-800/80 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center gap-4">
          <a href="/admin" className="w-8 h-8 rounded-lg flex items-center justify-center border border-slate-600 text-slate-400 hover:text-white transition-colors">
            <ArrowLeft size={16} />
          </a>
          <div>
            <h1 className="text-lg font-bold text-white flex items-center gap-2">
              <Bell size={20} className="text-teal-400" /> Notifications
            </h1>
            <p className="text-xs text-slate-400">System alerts and notifications</p>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6">
        <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 overflow-hidden">
          {notifications.length === 0 ? (
            <div className="p-12 text-center text-slate-500 text-sm">No notifications.</div>
          ) : (
            <div className="divide-y divide-slate-700/30">
              {notifications.map((n) => (
                <div key={n.id} className="px-5 py-4 hover:bg-slate-700/20 transition-colors">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5"><NotificationIcon type={n.type} /></div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-1">
                        <h3 className="text-sm font-medium text-white">{n.title}</h3>
                        <span className="text-[11px] text-slate-400 flex items-center gap-1 shrink-0">
                          <Clock size={10} />
                          {new Date(n.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">{n.message}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
