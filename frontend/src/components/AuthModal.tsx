import { useQueryClient } from "@tanstack/react-query";
import { LogOut, RefreshCw, User, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { loginUser, registerUser, updateUserPreferences } from "../services/api";
import { useAuthStore } from "../store/useAuthStore";
import { usePreferencesStore } from "../store/usePreferencesStore";

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function AuthModal({ isOpen, onClose }: AuthModalProps) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const setAuth = useAuthStore((s) => s.setAuth);
  const updateUser = useAuthStore((s) => s.updateUser);
  const logout = useAuthStore((s) => s.logout);

  const favoriteTeam = usePreferencesStore((s) => s.favoriteTeam);
  const region = usePreferencesStore((s) => s.region);
  const spoilerFree = usePreferencesStore((s) => s.spoilerFree);
  const setFavoriteTeam = usePreferencesStore((s) => s.setFavoriteTeam);
  const setRegion = usePreferencesStore((s) => s.setRegion);

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const formatAuthError = (err: unknown) => {
    const raw = err instanceof Error ? err.message : t("common.error");
    if (/invalid email or password/i.test(raw)) return t("auth.errInvalidCredentials");
    if (/email already registered/i.test(raw)) return t("auth.errEmailExists");
    return raw;
  };

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res =
        mode === "register"
          ? await registerUser({
              email,
              display_name: displayName,
              password,
              favorite_team: favoriteTeam,
              region,
              locale: i18n.language,
              spoiler_free: spoilerFree,
            })
          : await loginUser({ email, password });

      setAuth(res.access_token, res.user);
      if (mode === "login") {
        setFavoriteTeam(res.user.favorite_team ?? null);
        setRegion(res.user.region);
      }
      queryClient.invalidateQueries({ queryKey: ["pickem"] });
      onClose();
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSyncPreferences = async () => {
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const updated = await updateUserPreferences({
        favorite_team: favoriteTeam,
        region,
        locale: i18n.language,
        spoiler_free: spoilerFree,
      });
      updateUser(updated);
      setInfoMsg(t("auth.synced"));
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
          <h2 className="flex items-center gap-2 text-lg font-bold text-white">
            <User className="h-5 w-5 text-[var(--team-accent)]" />
            {user ? t("auth.profileTitle") : t("auth.modalTitle")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("teamModal.close")}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {user ? (
          <div className="mt-4 space-y-4">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
              <div className="text-base font-extrabold text-white">{user.display_name}</div>
              <div className="text-xs text-slate-400">{user.email}</div>
              <div className="mt-2 text-xs text-slate-300">
                {t("header.myTeam")}:{" "}
                <span className="font-bold text-[var(--team-accent)]">
                  {favoriteTeam || user.favorite_team || "-"}
                </span>{" "}
                • {region}
              </div>
            </div>

            {infoMsg && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                {infoMsg}
              </div>
            )}
            {errorMsg && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleSyncPreferences}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--team-primary)] px-4 py-2 text-xs font-bold text-[var(--team-contrast)] hover:opacity-90 disabled:opacity-60"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {t("auth.syncPrefs")}
              </button>
              <button
                type="button"
                onClick={() => {
                  logout();
                  setFavoriteTeam(null);
                  queryClient.removeQueries({ queryKey: ["pickem"] });
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
              >
                <LogOut className="h-3.5 w-3.5" />
                {t("auth.logout")}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="grid grid-cols-2 rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setMode("login")}
                className={`rounded-lg py-2 transition ${
                  mode === "login" ? "bg-slate-800 text-white" : "text-slate-400"
                }`}
              >
                {t("auth.loginTab")}
              </button>
              <button
                type="button"
                onClick={() => setMode("register")}
                className={`rounded-lg py-2 transition ${
                  mode === "register" ? "bg-slate-800 text-white" : "text-slate-400"
                }`}
              >
                {t("auth.registerTab")}
              </button>
            </div>

            {mode === "register" && (
              <div>
                <label
                  htmlFor="auth-display-name"
                  className="mb-1 block text-xs font-semibold text-slate-400"
                >
                  {t("auth.nameLabel")}
                </label>
                <input
                  id="auth-display-name"
                  type="text"
                  required
                  minLength={2}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-[var(--team-accent)] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="mb-1 block text-xs font-semibold text-slate-400"
              >
                {t("auth.emailLabel")}
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-[var(--team-accent)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="mb-1 block text-xs font-semibold text-slate-400"
              >
                {t("auth.passwordLabel")}
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-[var(--team-accent)] focus:outline-none"
              />
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[var(--team-primary)] py-2.5 text-sm font-bold text-[var(--team-contrast)] hover:opacity-90 disabled:opacity-60"
            >
              {mode === "register" ? t("auth.registerBtn") : t("auth.loginBtn")}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
