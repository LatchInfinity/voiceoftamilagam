"use client";

import { useState, useEffect, useRef } from "react";
import { useUserStore, bootstrapAuth } from "@/store/user-store";
import { useAppStore } from "@/store/app-store";
import KuralLoadingScreen from "@/components/kural-loading-screen";

export default function AuthGuard({
  children,
  signedOut,
}: {
  children: React.ReactNode;
  signedOut: React.ReactNode;
}) {
  const isAuthenticated = useUserStore((s) => s.isAuthenticated);
  const currentUser = useUserStore((s) => s.currentUser);
  const loadUserActivity = useAppStore((s) => s.loadUserActivity);

  const [checkingSession, setCheckingSession] = useState(true);
  const [loaderVisible, setLoaderVisible] = useState(true);

  const loadedActivityFor = useRef<string | null>(null);

  useEffect(() => {
    let active = true;

    void bootstrapAuth()
      .then(async (user) => {
        if (!active || !user) return;

        loadedActivityFor.current = user.id;
        await loadUserActivity();
      })
      .finally(() => {
        if (active) {
          setCheckingSession(false);
        }
      });

    return () => {
      active = false;
    };
  }, [loadUserActivity]);

  useEffect(() => {
    if (!isAuthenticated || !currentUser) {
      loadedActivityFor.current = null;
      return;
    }

    if (loadedActivityFor.current === currentUser.id) {
      return;
    }

    loadedActivityFor.current = currentUser.id;
    void loadUserActivity();
  }, [currentUser, isAuthenticated, loadUserActivity]);

  useEffect(() => {
    if (checkingSession) return;

    const timer = window.setTimeout(() => {
      setLoaderVisible(false);
    }, 520);

    return () => window.clearTimeout(timer);
  }, [checkingSession]);

  return (
    <>
      {!checkingSession && (isAuthenticated && currentUser ? children : signedOut)}
      {(checkingSession || loaderVisible) && <KuralLoadingScreen exiting={!checkingSession} />}
    </>
  );
}
