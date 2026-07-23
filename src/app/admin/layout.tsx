"use client";

import { useState, useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Rss,
  Newspaper,
  Image as ImageIcon,
  Headphones,
  BarChart3,
  DollarSign,
  Zap,
  Activity,
  Database,
  RefreshCw,
  ListTodo,
  AlertTriangle,
  FileText,
  Users,
  MessageSquare,
  Shield,
  Settings,
  HardDrive,
  Bell,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  X,
} from "lucide-react";

interface NavItem {
  label: string;
  href: string;
  icon: ReactNode;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

const navSections: NavSection[] = [
  {
    title: "MONITORING",
    items: [
      { label: "Dashboard", href: "/admin/dashboard", icon: <LayoutDashboard size={18} /> },
      { label: "RSS Feeds", href: "/admin/rss-monitor", icon: <Rss size={18} /> },
      { label: "News Monitor", href: "/admin/news-monitor", icon: <Newspaper size={18} /> },
      { label: "AI Images", href: "/admin/ai-images", icon: <ImageIcon size={18} aria-label="AI images" /> },
      { label: "TTS Monitor", href: "/admin/tts-monitor", icon: <Headphones size={18} /> },
    ],
  },
  {
    title: "ANALYTICS",
    items: [
      { label: "API Usage", href: "/admin/api-usage", icon: <BarChart3 size={18} /> },
      { label: "AI Costs", href: "/admin/costs", icon: <DollarSign size={18} /> },
      { label: "Performance", href: "/admin/performance", icon: <Zap size={18} /> },
      { label: "Analytics", href: "/admin/analytics", icon: <Activity size={18} /> },
    ],
  },
  {
    title: "SYSTEM",
    items: [
      { label: "Cache", href: "/admin/cache", icon: <Database size={18} /> },
      { label: "Sync Pipeline", href: "/admin/sync", icon: <RefreshCw size={18} /> },
      { label: "Queue", href: "/admin/queue", icon: <ListTodo size={18} /> },
      { label: "Health", href: "/admin/health", icon: <AlertTriangle size={18} /> },
    ],
  },
  {
    title: "MANAGEMENT",
    items: [
      { label: "Errors", href: "/admin/errors", icon: <AlertTriangle size={18} /> },
      { label: "Logs", href: "/admin/logs", icon: <FileText size={18} /> },
      { label: "Users", href: "/admin/users", icon: <Users size={18} /> },
      { label: "Comments", href: "/admin/comments", icon: <MessageSquare size={18} /> },
    ],
  },
  {
    title: "SECURITY",
    items: [
      { label: "Security", href: "/admin/security", icon: <Shield size={18} /> },
      { label: "Settings", href: "/admin/settings", icon: <Settings size={18} /> },
      { label: "Backup", href: "/admin/backup", icon: <HardDrive size={18} /> },
      { label: "Notifications", href: "/admin/notifications", icon: <Bell size={18} /> },
    ],
  },
];

function SidebarLink({
  item,
  isActive,
  collapsed,
}: {
  item: NavItem;
  isActive: boolean;
  collapsed: boolean;
}) {
  return (
    <Link
      href={item.href}
      className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
        isActive
          ? "bg-teal-500/15 text-teal-400"
          : "text-slate-400 hover:text-white hover:bg-white/5"
      }`}
      title={collapsed ? item.label : undefined}
    >
      <span className="flex-shrink-0">{item.icon}</span>
      {!collapsed && <span>{item.label}</span>}
    </Link>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);

  useEffect(() => {
    if (pathname === "/admin/login") return;

    let cancelled = false;
    fetch("/api/admin/auth/validate")
      .then((res) => {
        if (!cancelled) {
          if (!res.ok) {
            window.location.href = "/admin/login";
          } else {
            setAuthenticated(true);
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          window.location.href = "/admin/login";
        }
      });
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  if (pathname === "/admin/login") {
    return <>{children}</>;
  }

  if (authenticated === null) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-10 h-10 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-slate-400 text-sm">Verifying authentication...</p>
        </div>
      </div>
    );
  }

  const breadcrumbSegments = pathname
    .replace(/^\/admin\/?/, "")
    .split("/")
    .filter(Boolean);

  return (
    <div className="min-h-screen bg-slate-950 text-white flex">
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={`fixed top-0 left-0 h-full bg-slate-900 border-r border-slate-800 z-50 flex flex-col transition-all duration-300 ${
          collapsed ? "w-[68px]" : "w-64"
        } ${mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}
      >
        <div className={`flex items-center h-16 border-b border-slate-800 ${collapsed ? "justify-center px-2" : "px-5"}`}>
          {!collapsed && (
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-teal-400 to-cyan-500 flex items-center justify-center flex-shrink-0" aria-label="Kural admin logo">
                <span className="text-white font-bold text-sm">K</span>
              </div>
              <div className="min-w-0">
                <h1 className="text-sm font-bold text-white truncate">Kural</h1>
                <p className="text-[10px] text-slate-500 truncate">Admin Control Center</p>
              </div>
            </div>
          )}
          {collapsed && (
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-teal-400 to-cyan-500 flex items-center justify-center" aria-label="Kural admin logo">
              <span className="text-white font-bold text-sm">K</span>
            </div>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-6">
          {navSections.map((section) => (
            <div key={section.title}>
              {!collapsed && (
                <h3 className="px-3 mb-2 text-[10px] font-semibold tracking-widest text-slate-600 uppercase">
                  {section.title}
                </h3>
              )}
              <div className="space-y-0.5">
                {section.items.map((item) => (
                  <SidebarLink
                    key={item.href}
                    item={item}
                    isActive={pathname === item.href}
                    collapsed={collapsed}
                  />
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-slate-800 p-3">
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="hidden lg:flex items-center justify-center w-full gap-2 px-3 py-2 rounded-lg text-slate-500 hover:text-white hover:bg-white/5 transition-colors text-sm"
          >
            {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
            {!collapsed && <span>Collapse</span>}
          </button>
          <button
            onClick={() => {
              window.location.href = "/admin/login";
            }}
            className={`flex items-center gap-3 w-full px-3 py-2 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10 transition-colors text-sm ${
              collapsed ? "justify-center" : ""
            }`}
          >
            <LogOut size={18} />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      <div
        className={`flex-1 flex flex-col transition-all duration-300 ${
          collapsed ? "lg:ml-[68px]" : "lg:ml-64"
        }`}
      >
        <header className="sticky top-0 z-30 h-16 bg-slate-900/80 backdrop-blur-xl border-b border-slate-800 flex items-center justify-between px-4 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              className="lg:hidden w-9 h-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            </button>

            <nav className="flex items-center gap-1.5 text-sm">
              <Link href="/admin/dashboard" className="text-slate-500 hover:text-white transition-colors">
                Admin
              </Link>
              {breadcrumbSegments.map((segment, i) => (
                <span key={i} className="flex items-center gap-1.5">
                  <span className="text-slate-700">/</span>
                  <span className={`${i === breadcrumbSegments.length - 1 ? "text-white font-medium" : "text-slate-500 hover:text-white cursor-pointer"}`}>
                    {segment.charAt(0).toUpperCase() + segment.slice(1).replace(/-/g, " ")}
                  </span>
                </span>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <button className="relative w-9 h-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors">
              <Bell size={18} />
              <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-teal-500 rounded-full" />
            </button>

            <div className="h-6 w-px bg-slate-800" />

            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-teal-400 to-cyan-600 flex items-center justify-center">
                <span className="text-white text-xs font-bold">A</span>
              </div>
              <div className="hidden sm:block">
                <p className="text-sm font-medium text-white">Admin</p>
                <p className="text-[10px] text-slate-500">admin@kural.io</p>
              </div>
            </div>

            <button
              onClick={() => {
                window.location.href = "/admin/login";
              }}
              className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
              title="Logout"
            >
              <LogOut size={18} />
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 overflow-auto">{children}</main>
      </div>
    </div>
  );
}
