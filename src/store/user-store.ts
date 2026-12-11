"use client";
import { useAppStore } from "./app-store";
import { create } from "zustand";
import type { DailyTask, RewardData, StreakData, UserProfile } from "@/types";
import { authJsonFetch } from "@/lib/client-auth";
import { getStoredLanguage, isLanguageCode, type LanguageCode } from "@/lib/i18n";
import { isInternalMobileAuthEmail } from "@/lib/auth/validation";

const TASK_POOLS: DailyTask[][] = [
  [
    { id: "listen-articles", label: "Listen to 5 Articles", labelTa: "5 கட்டுரைகளை கேளுங்கள்", points: 20, progress: 0, target: 5, completed: false },
    { id: "listen-duration", label: "Listen for 10 Minutes", labelTa: "10 நிமிடம் கேளுங்கள்", points: 15, progress: 0, target: 10, completed: false },
    { id: "save-articles", label: "Bookmark While Listening", labelTa: "கேட்டு சேமிக்க", points: 10, progress: 0, target: 3, completed: false },
    { id: "share-article", label: "Share While Listening", labelTa: "கேட்டு பகிர", points: 15, progress: 0, target: 1, completed: false },
  ],
  [
    { id: "listen-articles", label: "Listen to 8 Articles", labelTa: "8 கட்டுரைகளை கேளுங்கள்", points: 25, progress: 0, target: 8, completed: false },
    { id: "listen-duration", label: "Listen for 15 Minutes", labelTa: "15 நிமிடம் கேளுங்கள்", points: 20, progress: 0, target: 15, completed: false },
    { id: "save-articles", label: "Bookmark 5 Articles", labelTa: "5 கட்டுரைகளை சேமிக்க", points: 15, progress: 0, target: 5, completed: false },
    { id: "share-article", label: "Share 2 Articles", labelTa: "2 கட்டுரைகளை பகிர", points: 20, progress: 0, target: 2, completed: false },
  ],
];

interface PublicUser {
  id: string;
  username?: string;
  name?: string;
  email: string;
  mobileNumber?: string;
  dateOfBirth?: string;
  hasPassword?: boolean;
  profileImage?: string;
  language?: LanguageCode;
  createdAt?: number;
}

interface AuthResponse {
  success?: boolean;
  error?: string;
  message?: string;
  dummy?: boolean;
  user?: PublicUser | null;
  resendCooldownSeconds?: number;
  expiresInSeconds?: number;
  remainingResends?: number;
}

interface RequestOtpInput {
  email?: string;
  mobileNumber?: string;
  purpose?: "LOGIN" | "SIGNUP" | "PASSWORD_RESET" | "signup" | "password-reset" | "reset";
  name?: string;
  dateOfBirth?: string;
  password?: string;
  confirmPassword?: string;
}

function createDefaultStreak(): StreakData {
  return {
    readingStreak: 0,
    listeningStreak: 0,
    bestReadingStreak: 0,
    bestListeningStreak: 0,
    lastReadDate: null,
    lastListenDate: null,
  };
}

function getDailyTaskPool(): DailyTask[] {
  const day = new Date().getDate();
  return TASK_POOLS[day % TASK_POOLS.length].map((task) => ({ ...task, progress: 0, completed: false }));
}

function createDefaultRewards(): RewardData {
  return {
    points: 0,
    level: 1,
    dailyTasks: getDailyTaskPool(),
    claimedMilestones: [],
    dailyCompletionBonusClaimed: false,
    lastDailyReset: new Date().toISOString().split("T")[0],
  };
}

function getReaderLevel(points: number): number {
  if (points <= 100) return 1;
  if (points <= 300) return 2;
  if (points <= 700) return 3;
  if (points <= 1500) return 4;
  return 5;
}

function updateStreak(lastDate: string | null, currentStreak: number, bestStreak: number): { newStreak: number; newBest: number } {
  const today = new Date().toISOString().split("T")[0];
  if (lastDate === today) return { newStreak: currentStreak, newBest: bestStreak };
  const yesterday = new Date(Date.now() - 86400000).toISOString().split("T")[0];
  const newStreak = lastDate === yesterday || lastDate === null ? (lastDate === null ? 0 : currentStreak) + 1 : 1;
  return { newStreak, newBest: Math.max(bestStreak, newStreak) };
}

function normalizeUser(user: PublicUser): UserProfile {
  const language = isLanguageCode(user.language) ? user.language : getStoredLanguage();
  const visibleEmail = isInternalMobileAuthEmail(user.email || "") ? "" : user.email;
  return {
    id: user.id,
    username: user.username || user.name || visibleEmail.split("@")[0] || user.mobileNumber || "Reader",
    email: visibleEmail,
    mobileNumber: user.mobileNumber || "",
    dateOfBirth: user.dateOfBirth || "",
    hasPassword: Boolean(user.hasPassword),
    passwordHash: "",
    profileImage: user.profileImage || "",
    language,
    createdAt: typeof user.createdAt === "number" ? user.createdAt : Date.now(),
    streak: createDefaultStreak(),
    rewards: createDefaultRewards(),
  };
}

interface UserState {
  currentUser: UserProfile | null;
  users: UserProfile[];
  isAuthenticated: boolean;
  sessionChecked: boolean;

  requestOtp: (input: string | RequestOtpInput) => Promise<{
    success: boolean;
    error?: string;
    message?: string;
    dummy?: boolean;
    resendCooldownSeconds?: number;
    expiresInSeconds?: number;
    remainingResends?: number;
  }>;
  /** Mobile signup: the WhatsApp code creates the account with its name and password. */
  verifyOtp: (
    mobileNumber: string,
    otp: string,
    signup: { name: string; password: string; confirmPassword: string },
  ) => Promise<{ success: boolean; error?: string; dummy?: boolean }>;
  loginWithMobile: (mobileNumber: string, password: string) => Promise<{ success: boolean; error?: string; dummy?: boolean }>;
  /** Forgot password: the WhatsApp code from requestOtp (PASSWORD_RESET) sets a new password. */
  resetMobilePassword: (mobileNumber: string, otp: string, password: string, confirmPassword: string) => Promise<{ success: boolean; error?: string }>;
  hydrateSession: () => Promise<UserProfile | null>;

  register: (data: { username: string; email: string; password: string; profileImage?: string }) => { success: boolean; error?: string };
  login: (email: string, password: string, rememberMe?: boolean) => Promise<{ success: boolean; error?: string; dummy?: boolean }>;
  resetPassword: (email: string, otp: string, password: string, confirmPassword: string) => Promise<{ success: boolean; error?: string; dummy?: boolean }>;
  logout: () => void;
  getCurrentUser: () => UserProfile | null;

  trackReading: (articleId?: string) => void;
  trackListening: () => void;
  getStreaks: () => StreakData;

  addPoints: (amount: number) => void;
  getReaderLevel: (points: number) => number;
  updateDailyTaskProgress: (taskId: string, increment: number) => void;
  claimMilestoneReward: (milestoneDay: number) => boolean;

  changePassword: (currentPassword: string, newPassword: string) => Promise<{ success: boolean; error?: string }>;
  updateProfileImage: (url: string) => void;
  removeProfileImage: () => void;
  setLanguagePreference: (language: LanguageCode) => void;
}

export const useUserStore = create<UserState>()((set, get) => ({
  currentUser: null,
  users: [],
  isAuthenticated: false,
  sessionChecked: false,

  requestOtp: async (input) => {
    try {
      const payload = typeof input === "string" ? { mobileNumber: input } : input;
      const response = await authJsonFetch<AuthResponse>("/api/auth/request-otp", {
        method: "POST",
        body: JSON.stringify({ ...payload, preferredLanguage: getStoredLanguage() }),
      });
      return {
        success: true,
        message: response.message,
        dummy: response.dummy,
        resendCooldownSeconds: response.resendCooldownSeconds,
        expiresInSeconds: response.expiresInSeconds,
        remainingResends: response.remainingResends,
      };
    } catch (error: unknown) {
      return { success: false, error: error instanceof Error ? error.message : "Login failed" };
    }
  },

  verifyOtp: async (mobileNumber, otp, signup) => {
    try {
      const response = await authJsonFetch<AuthResponse>("/api/auth/verify-otp", {
        method: "POST",
        body: JSON.stringify({
          mobileNumber,
          otp,
          ...signup,
          intent: "signup",
          preferredLanguage: getStoredLanguage(),
        }),
      });
      if (!response.user) return { success: false, error: "Login failed" };
      const user = normalizeUser(response.user);
      set({ currentUser: user, users: [user], isAuthenticated: true, sessionChecked: true });
      return { success: true, dummy: response.dummy };
    } catch (error: unknown) {
      return { success: false, error: error instanceof Error ? error.message : "Login failed" };
    }
  },

  hydrateSession: async () => {
    try {
      const response = await fetch("/api/auth/session", {
        credentials: "same-origin",
        cache: "no-store",
      });
      const data = await response.json().catch(() => ({})) as AuthResponse;
      if (!response.ok || !data.user) {
        set({ currentUser: null, users: [], isAuthenticated: false, sessionChecked: true });
        return null;
      }
      const user = normalizeUser(data.user);
      set({ currentUser: user, users: [user], isAuthenticated: true, sessionChecked: true });
      return user;
    } catch {
      set({ currentUser: null, users: [], isAuthenticated: false, sessionChecked: true });
      return null;
    }
  },

  register: () => ({ success: false, error: "Password login has been removed" }),

  login: async (email, password, rememberMe = false) => {
    try {
      const response = await authJsonFetch<AuthResponse>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password, rememberMe, preferredLanguage: getStoredLanguage() }),
      });
      if (!response.user) return { success: false, error: "Login failed" };
      const user = normalizeUser(response.user);
      set({ currentUser: user, users: [user], isAuthenticated: true, sessionChecked: true });
      return { success: true, dummy: response.dummy };
    } catch (error: unknown) {
      return { success: false, error: error instanceof Error ? error.message : "Login failed" };
    }
  },

  loginWithMobile: async (mobileNumber, password) => {
    try {
      const response = await authJsonFetch<AuthResponse>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ mobileNumber, password, preferredLanguage: getStoredLanguage() }),
      });
      if (!response.user) return { success: false, error: "Login failed" };
      const user = normalizeUser(response.user);
      set({ currentUser: user, users: [user], isAuthenticated: true, sessionChecked: true });
      return { success: true, dummy: response.dummy };
    } catch (error: unknown) {
      return { success: false, error: error instanceof Error ? error.message : "Login failed" };
    }
  },

  resetMobilePassword: async (mobileNumber, otp, password, confirmPassword) => {
    try {
      await authJsonFetch<AuthResponse>("/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ mobileNumber, otp, password, confirmPassword }),
      });
      return { success: true };
    } catch (error: unknown) {
      return { success: false, error: error instanceof Error ? error.message : "Failed to reset password" };
    }
  },

  resetPassword: async (email, otp, password, confirmPassword) => {
    try {
      const response = await authJsonFetch<AuthResponse>("/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ email, otp, password, confirmPassword }),
      });
      return { success: true, dummy: response.dummy };
    } catch (error: unknown) {
      return { success: false, error: error instanceof Error ? error.message : "Failed to reset password" };
    }
  },

  logout: () => {
    set({ currentUser: null, users: [], isAuthenticated: false, sessionChecked: true });
    void useAppStore.getState().loadUserActivity();
    authJsonFetch("/api/auth/logout", { method: "POST" }).catch(() => {});
  },

  getCurrentUser: () => get().currentUser,

  trackReading: (articleId) => {
    const { currentUser } = get();
    if (!currentUser) return;
    const streak = currentUser.streak || createDefaultStreak();
    const today = new Date().toISOString().split("T")[0];
    const { newStreak, newBest } = updateStreak(streak.lastReadDate, streak.readingStreak, streak.bestReadingStreak);
    const updatedUser = {
      ...currentUser,
      streak: { ...streak, readingStreak: newStreak, bestReadingStreak: newBest, lastReadDate: today },
    };
    set({ currentUser: updatedUser, users: [updatedUser] });
    if (articleId) {
      useAppStore.getState().rememberArticle(articleId, true);
      authJsonFetch("/api/user/history", {
        method: "POST",
        body: JSON.stringify({ articleId }),
      }).catch(() => {});
    }
  },

  trackListening: () => {
    const { currentUser } = get();
    if (!currentUser) return;
    const streak = currentUser.streak || createDefaultStreak();
    const today = new Date().toISOString().split("T")[0];
    const { newStreak, newBest } = updateStreak(streak.lastListenDate, streak.listeningStreak, streak.bestListeningStreak);
    const updatedUser = {
      ...currentUser,
      streak: { ...streak, listeningStreak: newStreak, bestListeningStreak: newBest, lastListenDate: today },
    };
    set({ currentUser: updatedUser, users: [updatedUser] });
  },

  getStreaks: () => get().currentUser?.streak || createDefaultStreak(),

  addPoints: (amount) => {
    const currentUser = get().currentUser;
    if (!currentUser) return;
    const rewards = currentUser.rewards || createDefaultRewards();
    const points = Math.max(0, rewards.points + amount);
    const updatedUser = {
      ...currentUser,
      rewards: { ...rewards, points, level: getReaderLevel(points) },
    };
    set({ currentUser: updatedUser, users: [updatedUser] });
  },

  getReaderLevel,

  updateDailyTaskProgress: (taskId, increment) => {
    const currentUser = get().currentUser;
    if (!currentUser) return;
    const today = new Date().toISOString().split("T")[0];
    const rewards = { ...(currentUser.rewards || createDefaultRewards()) };
    if (rewards.lastDailyReset !== today) {
      rewards.dailyTasks = getDailyTaskPool();
      rewards.dailyCompletionBonusClaimed = false;
      rewards.lastDailyReset = today;
    }
    const index = rewards.dailyTasks.findIndex((task) => task.id === taskId);
    if (index === -1) return;
    const task = rewards.dailyTasks[index];
    if (task.completed && task.progress >= task.target) return;

    const progress = Math.min(task.progress + increment, task.target);
    const completed = progress >= task.target;
    const points = rewards.points + (completed && !task.completed ? task.points : 0);
    const dailyTasks = rewards.dailyTasks.map((item, taskIndex) =>
      taskIndex === index ? { ...item, progress, completed: completed || item.completed } : item,
    );
    const updatedUser = {
      ...currentUser,
      rewards: { ...rewards, points, level: getReaderLevel(points), dailyTasks },
    };
    set({ currentUser: updatedUser, users: [updatedUser] });
  },

  claimMilestoneReward: (milestoneDay) => {
    const currentUser = get().currentUser;
    if (!currentUser) return false;
    const rewards = currentUser.rewards || createDefaultRewards();
    if (rewards.claimedMilestones.includes(milestoneDay)) return false;
    const points = rewards.points + (milestoneDay >= 30 ? 250 : 50);
    const updatedUser = {
      ...currentUser,
      rewards: {
        ...rewards,
        points,
        level: getReaderLevel(points),
        claimedMilestones: [...rewards.claimedMilestones, milestoneDay],
      },
    };
    set({ currentUser: updatedUser, users: [updatedUser] });
    return true;
  },

  changePassword: async (currentPassword, newPassword) => {
    try {
      await authJsonFetch<AuthResponse>("/api/user/password", {
        method: "PATCH",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const currentUser = get().currentUser;
      if (currentUser) {
        const updatedUser = { ...currentUser, hasPassword: true };
        set({ currentUser: updatedUser, users: [updatedUser] });
      }
      return { success: true };
    } catch (error: unknown) {
      return { success: false, error: error instanceof Error ? error.message : "Failed to change password" };
    }
  },

  updateProfileImage: (url) => {
    const currentUser = get().currentUser;
    if (!currentUser) return;
    const updatedUser = { ...currentUser, profileImage: url };
    set({ currentUser: updatedUser, users: [updatedUser] });
    authJsonFetch<AuthResponse>("/api/user/profile", {
      method: "PATCH",
      body: JSON.stringify({ profileImage: url }),
    }).catch(() => {});
  },

  removeProfileImage: () => {
    const currentUser = get().currentUser;
    if (!currentUser) return;
    const updatedUser = { ...currentUser, profileImage: "" };
    set({ currentUser: updatedUser, users: [updatedUser] });
    authJsonFetch<AuthResponse>("/api/user/profile", {
      method: "PATCH",
      body: JSON.stringify({ profileImage: "" }),
    }).catch(() => {});
  },

  setLanguagePreference: (language) => {
    const currentUser = get().currentUser;
    if (!currentUser || currentUser.language === language) return;
    const updatedUser = { ...currentUser, language };
    set({ currentUser: updatedUser, users: [updatedUser] });
    authJsonFetch<AuthResponse>("/api/user/profile", {
      method: "PATCH",
      body: JSON.stringify({ preferredLanguage: language }),
    }).catch(() => {});
  },
}));

export async function bootstrapAuth(): Promise<UserProfile | null> {
  return useUserStore.getState().hydrateSession();
}
