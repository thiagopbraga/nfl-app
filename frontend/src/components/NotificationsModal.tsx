import { useQuery } from "@tanstack/react-query";
import { Bell, CheckCircle2, Radio, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  fetchPushStatus,
  fetchVapidPublicKey,
  subscribePush,
  updatePushPreferences,
} from "../services/api";
import { usePreferencesStore } from "../store/usePreferencesStore";

interface NotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function NotificationsModal({ isOpen, onClose }: NotificationsModalProps) {
  const { t, i18n } = useTranslation();
  const favoriteTeam = usePreferencesStore((s) => s.favoriteTeam);
  const prefs = usePreferencesStore((s) => s.notificationPrefs);
  const updatePrefs = usePreferencesStore((s) => s.updateNotificationPrefs);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const { data: pushStatus } = useQuery({
    queryKey: ["pushStatus"],
    queryFn: fetchPushStatus,
    enabled: isOpen,
  });

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !pushStatus) return;
    if (pushStatus.vapid_configured) {
      console.info(
        `[notifications] Web Push VAPID worker active (scheduler: ${
          pushStatus.scheduler_enabled ? "auto 5m" : "manual"
        }, subscriptions: ${pushStatus.subscriptions_count}).`
      );
      return;
    }
    console.info(
      "[notifications] VAPID keys are not configured. Background push is unavailable; alerts stay in the local Notification API while the app is open."
    );
  }, [isOpen, pushStatus]);

  if (!isOpen) return null;

  const syncExistingSubscription = async (nextPrefs: typeof prefs) => {
    if (!("serviceWorker" in navigator)) return;
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (existing?.endpoint) {
        await updatePushPreferences({
          endpoint: existing.endpoint,
          favorite_team: favoriteTeam,
          locale: i18n.language,
          notify_kickoff: nextPrefs.kickoff,
          notify_news: nextPrefs.news,
          notify_final: nextPrefs.finalScore,
        });
      }
    } catch {
      // Sem assinatura push ativa
    }
  };

  const handleEnableNotifications = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      if (!("Notification" in window)) {
        setStatusMsg(t("notifications.unsupported"));
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatusMsg(t("notifications.denied"));
        return;
      }

      updatePrefs({ enabled: true });

      try {
        const vapid = await fetchVapidPublicKey();
        if (vapid.configured && vapid.public_key && "serviceWorker" in navigator) {
          const reg = await navigator.serviceWorker.ready;
          const existing = await reg.pushManager.getSubscription();
          const sub =
            existing ??
            (await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(vapid.public_key) as BufferSource,
            }));
          const json = sub.toJSON();
          if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
            await subscribePush({
              endpoint: json.endpoint,
              keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
              favorite_team: favoriteTeam,
              locale: i18n.language,
              notify_kickoff: prefs.kickoff,
              notify_news: prefs.news,
              notify_final: prefs.finalScore,
            });
          }
        }
      } catch {
        // Fallback local se VAPID ainda não estiver configurado
      }

      setStatusMsg(t("notifications.enabledSuccess"));
    } finally {
      setBusy(false);
    }
  };

  const handleTestNotification = () => {
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification("Gridiron Hub — NFL", {
        body: t("notifications.testBody", { team: favoriteTeam || "NFL" }),
        icon: "/icons/icon.svg",
      });
      setStatusMsg(t("notifications.testSent"));
    } else {
      setStatusMsg(t("notifications.enableFirst"));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-white">
              <Bell className="h-5 w-5 text-[var(--team-accent)]" />
              {t("notifications.title")}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {t("notifications.subtitle", { team: favoriteTeam || "NFL" })}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("teamModal.close")}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {pushStatus && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-[11px] text-slate-300">
            <Radio className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--team-accent)]" />
            <span>
              {pushStatus.vapid_configured
                ? t("notifications.pushReady")
                : t("notifications.pushPreview")}
            </span>
          </div>
        )}

        <div className="my-4 space-y-3 text-sm">
          {(
            [
              ["kickoff", t("notifications.prefKickoff")],
              ["news", t("notifications.prefNews")],
              ["finalScore", t("notifications.prefFinal")],
            ] as const
          ).map(([key, label]) => (
            <label
              key={key}
              className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5"
            >
              <span className="text-slate-200">{label}</span>
              <input
                type="checkbox"
                checked={prefs[key]}
                onChange={(e) => {
                  const next = { ...prefs, [key]: e.target.checked };
                  updatePrefs({ [key]: e.target.checked });
                  syncExistingSubscription(next);
                }}
                className="h-4 w-4 accent-[var(--team-primary)]"
              />
            </label>
          ))}
        </div>

        {statusMsg && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleTestNotification}
            className="rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700"
          >
            {t("notifications.testBtn")}
          </button>
          <button
            type="button"
            onClick={handleEnableNotifications}
            disabled={busy}
            className="rounded-xl bg-[var(--team-primary)] px-4 py-2 text-xs font-bold text-[var(--team-contrast)] hover:opacity-90 disabled:opacity-60"
          >
            {prefs.enabled ? t("notifications.updateBtn") : t("notifications.enableBtn")}
          </button>
        </div>
      </div>
    </div>
  );
}
