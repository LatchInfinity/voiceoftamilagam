"use client";
import { useState, useRef, useEffect } from "react";
import { useUserStore } from "@/store/user-store";
import { useAppStore } from "@/store/app-store";
import { LogOut, Bookmark, Clock, User } from "lucide-react";
import { useLanguage } from "@/components/language-provider";

export default function ProfileMenu() {
  const currentUser = useUserStore((s) => s.currentUser);
  const logout = useUserStore((s) => s.logout);
  const setActiveNav = useAppStore((s) => s.setActiveNav);
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  if (!currentUser) return null;

  const avatar = currentUser.profileImage || currentUser.username[0].toUpperCase();
  const isImage = currentUser.profileImage.length > 0;
  const contactLabel = currentUser.mobileNumber || currentUser.email;

  return (
    <div className="notranslate relative" ref={ref} translate="no">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 p-1 rounded-md hover:bg-surface-highlight transition-colors cursor-pointer"
      >
        <div className="w-6 h-6 rounded-full bg-accent/10 flex items-center justify-center overflow-hidden">
          {isImage ? (
            <img src={avatar} alt="" className="w-full h-full object-cover" />
          ) : (
            <span className="text-[10px] font-bold text-accent">{avatar}</span>
          )}
        </div>
        <span className="text-xs font-medium text-foreground-secondary hidden sm:block max-w-[80px] truncate">
          {currentUser.username}
        </span>
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1 w-56 bg-surface border border-border rounded-sm shadow-lg z-[300]">
          <div className="px-3 py-2.5 border-b border-border">
            <p className="text-xs font-semibold text-foreground truncate">{currentUser.username}</p>
            {contactLabel && <p className="text-[10px] text-foreground-secondary/50 truncate">{contactLabel}</p>}
          </div>

          <div className="py-1">
            <button
              onClick={() => { setOpen(false); setActiveNav("profile"); }}
              className="flex items-center gap-2 w-full px-3 py-2 text-xs text-foreground-secondary hover:bg-surface-highlight transition-colors cursor-pointer"
            >
              <User size={13} />
              {t("common.profile")}
            </button>
            <button
              onClick={() => { setOpen(false); setActiveNav("saved"); }}
              className="flex items-center gap-2 w-full px-3 py-2 text-xs text-foreground-secondary hover:bg-surface-highlight transition-colors cursor-pointer"
            >
              <Bookmark size={13} />
              {t("common.savedArticles")}
            </button>
            <button
              onClick={() => { setOpen(false); setActiveNav("history"); }}
              className="flex items-center gap-2 w-full px-3 py-2 text-xs text-foreground-secondary hover:bg-surface-highlight transition-colors cursor-pointer"
            >
              <Clock size={13} />
              {t("common.readingHistory")}
            </button>
          </div>

          <div className="border-t border-border py-1">
            <button
              onClick={() => { logout(); setOpen(false); }}
              className="flex items-center gap-2 w-full px-3 py-2 text-xs text-foreground hover:bg-surface-highlight transition-colors cursor-pointer"
            >
              <LogOut size={13} />
              {t("profile.logout")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
