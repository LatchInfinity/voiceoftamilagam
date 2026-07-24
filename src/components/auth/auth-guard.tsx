"use client";
import { useState, useEffect, useRef } from "react";
import { useUserStore, bootstrapAuth } from "@/store/user-store";
import { useAppStore } from "@/store/app-store";
import LoginForm from "@/components/auth/login-form";
import { useLanguage } from "@/components/language-provider";

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useUserStore((s) => s.isAuthenticated);
  const currentUser = useUserStore((s) => s.currentUser);
  const loadUserActivity = useAppStore((s) => s.loadUserActivity);
  const { t } = useLanguage();
  const [checkingSession, setCheckingSession] = useState(true);
  const loadedActivityFor = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    void bootstrapAuth().then(async (user) => {
      if (!active || !user) return;
      loadedActivityFor.current = user.id;
      await loadUserActivity();
    }).finally(() => {
      if (active) setCheckingSession(false);
    });
    return () => { active = false; };
  }, [loadUserActivity]);

  useEffect(() => {
    if (!isAuthenticated || !currentUser) {
      loadedActivityFor.current = null;
      return;
    }
    if (loadedActivityFor.current === currentUser.id) return;
    loadedActivityFor.current = currentUser.id;
    void loadUserActivity();
  }, [currentUser, isAuthenticated, loadUserActivity]);

  if (checkingSession) {
    return (
      <div className="min-h-screen grid place-items-center bg-background px-6">
        <div className="kural-glass-panel max-w-sm w-full text-center p-8 rounded-[28px]">
          <div className="mx-auto mb-4 w-12 h-12 rounded-2xl bg-accent text-white grid place-items-center font-black shadow-lg shadow-accent/20">
            K
          </div>
          <p className="text-sm font-bold text-foreground">{t("auth.opening")}</p>
          <p className="text-xs text-foreground-secondary/70 mt-1">{t("auth.checkingProfile")}</p>
        </div>
      </div>
    );
  }

  if (isAuthenticated && currentUser) {
    return <>{children}</>;
  }

  return <LoginForm />;
}
