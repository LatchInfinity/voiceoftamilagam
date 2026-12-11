"use client";
import { useState } from "react";
import { motion } from "framer-motion";
import { X, Lock, Eye, EyeOff } from "lucide-react";
import { useUserStore } from "@/store/user-store";
import { useLanguage } from "@/components/language-provider";
import { knownMessageKey } from "@/lib/i18n";
import { passwordValidationError } from "@/lib/auth/validation";

export default function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const changePassword = useUserStore((s) => s.changePassword);
  const currentUser = useUserStore((s) => s.currentUser);
  const { t } = useLanguage();
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const hasExistingPassword = Boolean(currentUser?.hasPassword);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (hasExistingPassword && !currentPw) { setError(t("profile.enterCurrentPassword")); return; }
    // The same rules the server applies (8+ characters, upper and lower case, a number, a symbol).
    const newPwError = passwordValidationError(newPw);
    if (newPwError) { setError(t(knownMessageKey(newPwError) || "profile.passwordMin")); return; }
    if (newPw !== confirmPw) { setError(t("profile.passwordMismatch")); return; }
    setLoading(true);
    const result = await changePassword(hasExistingPassword ? currentPw : "", newPw);
    setLoading(false);
    if (!result.success) {
      setError(t(knownMessageKey(result.error) || "profile.changePasswordFailed"));
    } else {
      setSuccess(true);
      setTimeout(onClose, 1500);
    }
  };

  const inputClass = "w-full bg-background border border-border rounded-sm px-3 py-2 text-xs text-foreground focus:outline-none focus:border-accent transition-colors pr-8";

  return (
    <div className="fixed inset-0 z-[400] flex items-center justify-center bg-black/40" onClick={onClose}>
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.15 }}
        className="bg-surface border border-border rounded-sm shadow-lg w-full max-w-xs mx-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <div className="flex items-center gap-2">
            <Lock size={13} style={{ color: "var(--color-accent)" }} />
            <span className="text-xs font-semibold text-foreground">{hasExistingPassword ? t("profile.changePassword") : t("profile.setPassword")}</span>
          </div>
          <button onClick={onClose} className="p-1 rounded-sm text-foreground-secondary hover:text-foreground hover:bg-surface-highlight transition-colors cursor-pointer" aria-label={t("common.close")}>
            <X size={14} />
          </button>
        </div>

        {success ? (
          <div className="px-4 py-6 text-center">
            <div className="text-xs font-semibold text-accent mb-1">{t("profile.passwordChanged")}</div>
            <div className="text-[10px] text-foreground-secondary/60">{t("profile.passwordUpdated")}</div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-4 flex flex-col gap-3">
            {hasExistingPassword && (
              <div>
                <label className="text-[10px] font-semibold text-foreground-secondary/70 mb-1 block">{t("profile.currentPassword")}</label>
                <div className="relative">
                  <input type={showCurrent ? "text" : "password"} value={currentPw} onChange={e => setCurrentPw(e.target.value)} className={inputClass} placeholder={t("profile.enterCurrentPassword")} autoComplete="current-password" />
                  <button type="button" onClick={() => setShowCurrent(!showCurrent)} className="absolute right-2 top-1/2 -translate-y-1/2 text-foreground-secondary/40 hover:text-foreground-secondary cursor-pointer">
                    {showCurrent ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                </div>
              </div>
            )}
            <div>
              <label className="text-[10px] font-semibold text-foreground-secondary/70 mb-1 block">{t("profile.newPassword")}</label>
              <div className="relative">
                <input type={showNew ? "text" : "password"} value={newPw} onChange={e => setNewPw(e.target.value)} className={inputClass} placeholder={t("profile.minimumEight")} autoComplete="new-password" />
                <button type="button" onClick={() => setShowNew(!showNew)} className="absolute right-2 top-1/2 -translate-y-1/2 text-foreground-secondary/40 hover:text-foreground-secondary cursor-pointer">
                  {showNew ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
              </div>
              <p className="mt-1 text-[10px] leading-snug text-foreground-secondary/55">{t("auth.passwordRules")}</p>
            </div>
            <div>
              <label className="text-[10px] font-semibold text-foreground-secondary/70 mb-1 block">{t("profile.confirmPassword")}</label>
              <div className="relative">
                <input type={showConfirm ? "text" : "password"} value={confirmPw} onChange={e => setConfirmPw(e.target.value)} className={inputClass} placeholder={t("profile.reenterNewPassword")} autoComplete="new-password" />
                <button type="button" onClick={() => setShowConfirm(!showConfirm)} className="absolute right-2 top-1/2 -translate-y-1/2 text-foreground-secondary/40 hover:text-foreground-secondary cursor-pointer">
                  {showConfirm ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
              </div>
            </div>
            {error && <div className="text-[10px] text-red-500 text-center">{error}</div>}
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={onClose} className="flex-1 px-3 py-1.5 text-xs text-foreground-secondary border border-border rounded-sm hover:bg-surface-highlight transition-colors cursor-pointer">
                {t("common.cancel")}
              </button>
              <button type="submit" disabled={loading} className="flex-1 px-3 py-1.5 text-xs font-semibold text-white bg-accent rounded-sm hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer">
                {loading ? t("profile.saving") : t("profile.savePassword")}
              </button>
            </div>
          </form>
        )}
      </motion.div>
    </div>
  );
}
