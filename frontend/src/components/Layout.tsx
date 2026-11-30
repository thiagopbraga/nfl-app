import { useQuery } from "@tanstack/react-query";
import {
  Award,
  Bell,
  BookOpen,
  CalendarDays,
  Eye,
  EyeOff,
  Flag,
  Globe,
  History,
  Home,
  MoreHorizontal,
  Newspaper,
  Shield,
  Star,
  Trophy,
  User,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { NavLink } from "react-router-dom";
import { fetchTeams } from "../services/api";
import { useAuthStore } from "../store/useAuthStore";
import { usePreferencesStore } from "../store/usePreferencesStore";
import { AuthModal } from "./AuthModal";
import { NotificationsModal } from "./NotificationsModal";
import { TeamSelectorModal } from "./TeamSelectorModal";

export function Layout({ children }: { children: ReactNode }) {
  const { t, i18n } = useTranslation();
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [notifModalOpen, setNotifModalOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const authUser = useAuthStore((s) => s.user);

  const favoriteTeam = usePreferencesStore((s) => s.favoriteTeam);
  const region = usePreferencesStore((s) => s.region);
  const setRegion = usePreferencesStore((s) => s.setRegion);
  const spoilerFree = usePreferencesStore((s) => s.spoilerFree);
  const toggleSpoilerFree = usePreferencesStore((s) => s.toggleSpoilerFree);
  const notifEnabled = usePreferencesStore((s) => s.notificationPrefs.enabled);

  const { data: teamsData } = useQuery({
    queryKey: ["teams"],
    queryFn: fetchTeams,
    staleTime: 1000 * 60 * 30,
  });

  const favTeamMeta = teamsData?.teams.find((team) => team.abbr === favoriteTeam) ?? null;

  const isPt = i18n.language.toLowerCase().startsWith("pt");
  const toggleLanguage = () => {
    i18n.changeLanguage(isPt ? "en-US" : "pt-BR");
  };

  const navItems = [
    { to: "/", label: t("nav.home"), icon: Home },
    { to: "/games", label: t("nav.games"), icon: CalendarDays },
    { to: "/teams", label: t("nav.teams"), icon: Shield },
    { to: "/playoffs", label: t("nav.playoffs"), icon: Award },
    { to: "/history", label: t("nav.history"), icon: History },
    { to: "/news", label: t("nav.news"), icon: Newspaper },
    { to: "/pickem", label: t("nav.pickem"), icon: Trophy },
    { to: "/glossary", label: t("nav.glossary"), icon: BookOpen },
    { to: "/brasil", label: t("nav.brazil"), icon: Flag },
  ];

  const mobilePrimary = navItems.filter((item) =>
    ["/", "/games", "/teams", "/news"].includes(item.to)
  );
  const mobileExtra = navItems.filter(
    (item) => !["/", "/games", "/teams", "/news"].includes(item.to)
  );

  return (
    <div className="min-h-screen overflow-x-clip bg-[#090d16] pb-20 text-slate-100 md:pb-8">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-800/90 bg-[#090d16]/95 backdrop-blur-md">
        <div
          className="h-1 w-full transition-colors duration-300"
          style={{
            background:
              "linear-gradient(90deg, var(--team-primary), var(--team-accent), var(--team-secondary))",
          }}
        />
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-2.5">
          {/* Brand */}
          <NavLink to="/" className="flex min-w-0 shrink-0 items-center gap-2.5">
            <img src="/icons/icon.svg" alt="Gridiron Hub" className="h-8 w-8 shrink-0 rounded-lg" />
            <div className="hidden sm:block">
              <div className="text-sm font-extrabold tracking-tight text-white">
                {t("app.name")}
              </div>
              <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                {t("app.tagline")}
              </div>
            </div>
          </NavLink>

          {/* Utility Controls */}
          <div className="flex shrink-0 items-center gap-1.5">
            {/* Spoiler-Free Toggle */}
            <button
              type="button"
              onClick={toggleSpoilerFree}
              aria-label={spoilerFree ? t("header.spoilerActive") : t("header.spoilerFree")}
              title={spoilerFree ? t("header.spoilerActive") : t("header.spoilerFree")}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                spoilerFree
                  ? "border-amber-500/60 bg-amber-500/15 text-amber-300"
                  : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
              }`}
            >
              {spoilerFree ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              <span className="hidden md:inline">
                {spoilerFree ? t("header.spoilerActive") : t("header.spoilerFree")}
              </span>
            </button>

            {/* Notifications Bell */}
            <button
              type="button"
              onClick={() => setNotifModalOpen(true)}
              aria-label={t("notifications.title")}
              title={t("notifications.title")}
              className={`rounded-xl border p-1.5 transition ${
                notifEnabled
                  ? "border-[var(--team-accent)]/60 bg-[var(--team-surface-tint)] text-[var(--team-accent)]"
                  : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
              }`}
            >
              <Bell className="h-4 w-4" />
            </button>

            {/* Region Selector (BR / US) */}
            <div
              className="flex rounded-xl border border-slate-700 bg-slate-900 p-0.5 text-xs font-bold"
              title={t("header.region")}
            >
              {(["BR", "US"] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setRegion(code)}
                  aria-label={`${t("header.region")}: ${code}`}
                  className={`rounded-lg px-2 py-1 transition ${
                    region === code
                      ? "bg-slate-700 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>

            {/* Language Switch */}
            <button
              type="button"
              onClick={toggleLanguage}
              aria-label={isPt ? "Mudar idioma para inglês" : "Switch language to Portuguese"}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-slate-200 transition hover:border-slate-500"
              title="PT-BR / EN-US"
            >
              <Globe className="h-3.5 w-3.5 text-slate-400" />
              {isPt ? "PT" : "EN"}
            </button>

            {/* Favorite Team Picker */}
            <button
              type="button"
              onClick={() => setTeamModalOpen(true)}
              aria-label={favTeamMeta ? `${t("header.myTeam")}: ${favTeamMeta.name}` : t("header.selectTeam")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:border-[var(--team-accent)]"
            >
              {favTeamMeta ? (
                <>
                  <img
                    src={favTeamMeta.logo_url}
                    alt={favTeamMeta.abbr}
                    className="h-5 w-5 object-contain"
                  />
                  <span className="hidden sm:inline">{favTeamMeta.abbr}</span>
                </>
              ) : (
                <>
                  <Star className="h-4 w-4 text-amber-400" />
                  <span className="hidden xl:inline">{t("header.selectTeam")}</span>
                </>
              )}
            </button>

            {/* Account / Auth Button */}
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              aria-label={authUser ? authUser.display_name : t("auth.loginBtn")}
              title={authUser ? authUser.display_name : t("auth.loginBtn")}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                authUser
                  ? "border-[var(--team-accent)]/60 bg-[var(--team-surface-tint)] text-white"
                  : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
              }`}
            >
              <User className="h-4 w-4" />
              {authUser && (
                <span className="hidden max-w-[84px] truncate sm:inline">
                  {authUser.display_name.split(" ")[0]}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Dedicated Desktop Navigation Strip (prevents link clipping/overlap at all widths) */}
        <div className="hidden border-t border-slate-800/70 lg:block">
          <nav className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-4 py-1.5">
            {navItems.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === "/"}
                className={({ isActive }) =>
                  `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
                    isActive
                      ? "bg-[var(--team-surface-tint)] text-white ring-1 ring-[var(--team-accent)]/50"
                      : "text-slate-400 hover:bg-slate-800/70 hover:text-white"
                  }`
                }
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl overflow-x-clip px-4 py-6">{children}</main>

      {/* Mobile "More" Drawer */}
      {mobileMoreOpen && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/70 backdrop-blur-xs lg:hidden">
          <div className="w-full rounded-t-3xl border-t border-slate-700 bg-slate-900 p-5">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-sm font-bold text-white">{t("nav.more")}</span>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 pb-4">
              {mobileExtra.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={() => setMobileMoreOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 rounded-2xl border p-3.5 text-sm font-bold ${
                      isActive
                        ? "border-[var(--team-accent)] bg-[var(--team-surface-tint)] text-white"
                        : "border-slate-800 bg-slate-950/70 text-slate-200"
                    }`
                  }
                >
                  <Icon className="h-4 w-4 text-[var(--team-accent)]" />
                  {label}
                </NavLink>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Mobile/Tablet Bottom Nav */}
      <nav className="fixed right-0 bottom-0 left-0 z-40 grid grid-cols-5 border-t border-slate-800 bg-[#090d16]/95 backdrop-blur-md lg:hidden">
        {mobilePrimary.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            className={({ isActive }) =>
              `flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold transition ${
                isActive ? "text-[var(--team-accent)]" : "text-slate-400"
              }`
            }
          >
            <Icon className="h-4 w-4" />
            <span>{label}</span>
          </NavLink>
        ))}
        <button
          type="button"
          onClick={() => setMobileMoreOpen(true)}
          className="flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold text-slate-400 hover:text-white"
        >
          <MoreHorizontal className="h-4 w-4" />
          <span>{t("nav.more")}</span>
        </button>
      </nav>

      <TeamSelectorModal isOpen={teamModalOpen} onClose={() => setTeamModalOpen(false)} />
      <NotificationsModal isOpen={notifModalOpen} onClose={() => setNotifModalOpen(false)} />
      <AuthModal isOpen={authModalOpen} onClose={() => setAuthModalOpen(false)} />
    </div>
  );
}
