"use client";
import { csrfHeaders } from "@/lib/client-auth";
import { useState, useRef } from "react";
import { useUserStore } from "@/store/user-store";
import { User, Camera, Lock, Trash2, Upload, X } from "lucide-react";
import LanguageSwitcher from "@/components/language-switcher";
import { useLanguage } from "@/components/language-provider";
import ChangePasswordModal from "@/components/auth/change-password-modal";

const ACCEPT = "image/jpeg,image/png,image/webp";
const MAX_SIZE = 5 * 1024 * 1024;

export default function ProfilePage() {
  const { t } = useLanguage();
  const currentUser = useUserStore((s) => s.currentUser);
  const logout = useUserStore((s) => s.logout);
  const updateProfileImage = useUserStore((s) => s.updateProfileImage);
  const removeProfileImage = useUserStore((s) => s.removeProfileImage);

  if (!currentUser) return null;

  return (
    <div className="notranslate max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 min-h-screen" translate="no">
      <div className="flex items-center gap-2 mb-6">
        <User size={16} className="text-accent" />
        <h1 className="text-lg font-bold tracking-tight text-foreground">{t("profile.settings")}</h1>
        <div className="h-[1px] flex-1" style={{ background: "linear-gradient(90deg, var(--color-accent)30, transparent)" }} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="md:col-span-2">
          <ProfileSection
            currentUser={currentUser}
            updateProfileImage={updateProfileImage}
            removeProfileImage={removeProfileImage}
            logout={logout}
          />
        </div>
      </div>
    </div>
  );
}

function ProfileSection({
  currentUser, updateProfileImage, removeProfileImage, logout,
}: {
  currentUser: NonNullable<ReturnType<typeof useUserStore.getState>["currentUser"]>;
  updateProfileImage: (url: string) => void;
  removeProfileImage: () => void;
  logout: () => void;
}) {
  const { t } = useLanguage();
  const [showPicModal, setShowPicModal] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);

  const avatar = currentUser.profileImage || currentUser.username[0].toUpperCase();
  const isImage = currentUser.profileImage.length > 0;
  const contactLabel = currentUser.mobileNumber || currentUser.email;

  return (
    <div className="bg-surface border border-border rounded-sm">
      <div className="p-6 flex flex-col items-center gap-4">
        <div className="relative">
          <div className="w-20 h-20 rounded-full bg-accent/10 flex items-center justify-center overflow-hidden">
            {isImage ? (
              <img src={avatar} alt="" className="w-full h-full object-cover" />
            ) : (
              <span className="text-2xl font-bold text-accent">{avatar}</span>
            )}
          </div>
          <button
            onClick={() => setShowPicModal(true)}
            className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-accent flex items-center justify-center hover:bg-accent-soft transition-colors cursor-pointer"
          >
            <Camera size={12} className="text-white" />
          </button>
        </div>
        <div className="text-center">
          <p className="text-sm font-bold text-foreground">{currentUser.username}</p>
          {contactLabel && <p className="text-xs text-foreground-secondary/60 mt-0.5">{contactLabel}</p>}
        </div>
        <div className="flex w-full max-w-xs flex-col gap-2">
          {currentUser.hasPassword && (
            <button
              type="button"
              onClick={() => setShowPasswordModal(true)}
              className="flex w-full items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-foreground-secondary border border-border rounded-sm hover:bg-surface-highlight transition-colors cursor-pointer"
            >
              <Lock size={13} />
              {t("profile.changePassword")}
            </button>
          )}
          <button
            onClick={() => { logout(); }}
            className="flex w-full items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-foreground-secondary border border-border rounded-sm hover:bg-surface-highlight transition-colors cursor-pointer"
          >
            {t("profile.logout")}
          </button>
        </div>
        <div className="w-full max-w-xs border-t border-border pt-4">
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-foreground-secondary/60">
            {t("profile.languageSection")}
          </div>
          <LanguageSwitcher />
        </div>
      </div>

      {showPicModal && (
        <ProfilePictureInline
          currentAvatar={currentUser.profileImage}
          onClose={() => setShowPicModal(false)}
          updateProfileImage={updateProfileImage}
          removeProfileImage={removeProfileImage}
        />
      )}
      {showPasswordModal && <ChangePasswordModal onClose={() => setShowPasswordModal(false)} />}
    </div>
  );
}

function ProfilePictureInline({ currentAvatar, onClose, updateProfileImage, removeProfileImage }: {
  currentAvatar: string;
  onClose: () => void;
  updateProfileImage: (url: string) => void;
  removeProfileImage: () => void;
}) {
  const { t } = useLanguage();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  // Kept in state because a dropped file never reaches the hidden file input.
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const handleFile = async (file: File) => {
    setError("");
    setSelectedFile(null);
    setPreview(null);
    if (!ACCEPT.includes(file.type)) { setError(t("profile.acceptedFormats")); return; }
    if (file.size > MAX_SIZE) { setError(t("profile.fileTooLarge")); return; }
    setSelectedFile(file);
    const reader = new FileReader();
    reader.onload = (e) => setPreview(e.target?.result as string);
    reader.readAsDataURL(file);
  };

  const handleUpload = async () => {
    if (!preview || !selectedFile) return;
    setLoading(true);
    setError("");
    const form = new FormData();
    form.append("file", selectedFile);
    try {
      const res = await fetch("/api/upload/profile", { method: "POST", headers: csrfHeaders(), body: form });
      const data = await res.json();
      if (!res.ok) { setError(t("profile.uploadFailed")); setLoading(false); return; }
      updateProfileImage(data.url);
      onClose();
    } catch {
      setError(t("profile.uploadFailed"));
      setLoading(false);
    }
  };

  return (
    <div className="border-t border-border p-4">
      <div className="flex items-center gap-2 mb-3">
        <Camera size={12} style={{ color: "var(--color-accent)" }} />
        <span className="text-xs font-semibold text-foreground">{t("profile.picture")}</span>
        <button type="button" onClick={onClose} className="ml-auto p-1 rounded-sm text-foreground-secondary hover:text-foreground hover:bg-surface-highlight transition-colors cursor-pointer">
          <X size={12} />
        </button>
      </div>
      <div className="flex flex-col items-center gap-3">
        <div
          className={`w-20 h-20 rounded-full overflow-hidden bg-background border-2 border-dashed flex items-center justify-center transition-colors ${dragOver ? "border-accent bg-accent/5" : "border-border"}`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files[0]; if (f) handleFile(f); }}
        >
          {preview ? (
            <img src={preview} alt={t("common.preview")} className="w-full h-full object-cover" />
          ) : currentAvatar ? (
            <img src={currentAvatar} alt={t("common.current")} className="w-full h-full object-cover" />
          ) : (
            <Camera size={20} style={{ color: "var(--color-foreground-secondary)", opacity: 0.3 }} />
          )}
        </div>
        <input ref={inputRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
        {!preview && (
          <button onClick={() => inputRef.current?.click()} className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-accent border border-accent/30 rounded-sm hover:bg-accent/5 transition-colors cursor-pointer">
            <Upload size={12} />
            {t("profile.chooseImage")}
          </button>
        )}
        {preview && (
          <div className="flex gap-2 w-full max-w-xs">
            <button onClick={handleUpload} disabled={loading} className="flex-1 px-3 py-1.5 text-xs font-semibold text-white bg-accent rounded-sm hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer">
              {loading ? t("profile.uploading") : t("common.save")}
            </button>
            <button onClick={() => { setPreview(null); setSelectedFile(null); if (inputRef.current) inputRef.current.value = ""; }} className="px-3 py-1.5 text-xs text-foreground-secondary border border-border rounded-sm hover:bg-surface-highlight transition-colors cursor-pointer">
              {t("common.cancel")}
            </button>
          </div>
        )}
        {currentAvatar && !preview && (
          <button onClick={() => { removeProfileImage(); onClose(); }} className="flex items-center gap-1 text-[10px] text-foreground-secondary/50 hover:text-red-500 transition-colors cursor-pointer">
            <Trash2 size={11} />
            {t("profile.removeImage")}
          </button>
        )}
        {error && <div className="text-[10px] text-red-500 text-center">{error}</div>}
      </div>
    </div>
  );
}
