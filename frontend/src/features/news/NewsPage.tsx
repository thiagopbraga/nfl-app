import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Newspaper } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { fetchNews } from "../../services/api";
import { usePreferencesStore } from "../../store/usePreferencesStore";
import { formatRelativeDate } from "../../utils/formatDate";

export function NewsPage() {
  const { t, i18n } = useTranslation();
  const favoriteTeam = usePreferencesStore((s) => s.favoriteTeam);
  const includeEnglishNews = usePreferencesStore((s) => s.includeEnglishNews);
  const setIncludeEnglishNews = usePreferencesStore((s) => s.setIncludeEnglishNews);

  const [scope, setScope] = useState<"all" | "favorite">("all");
  const isPt = i18n.language.toLowerCase().startsWith("pt");
  const activeTeam = scope === "favorite" && favoriteTeam ? favoriteTeam : null;

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["news", "feed", i18n.language, activeTeam, includeEnglishNews],
    queryFn: () =>
      fetchNews({
        lang: i18n.language,
        team: activeTeam,
        limit: 24,
        include_en: includeEnglishNews,
      }),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold text-white sm:text-3xl">{t("news.title")}</h1>
          <p className="mt-1 text-sm text-slate-400">{t("news.subtitle")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {favoriteTeam && (
            <div className="flex rounded-xl border border-slate-800 bg-slate-900 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setScope("all")}
                className={`rounded-lg px-3 py-1.5 transition ${
                  scope === "all" ? "bg-slate-800 text-white" : "text-slate-400"
                }`}
              >
                {t("news.filterAll")}
              </button>
              <button
                type="button"
                onClick={() => setScope("favorite")}
                className={`rounded-lg px-3 py-1.5 transition ${
                  scope === "favorite" ? "bg-slate-800 text-white" : "text-slate-400"
                }`}
              >
                {t("news.filterFavorite")} ({favoriteTeam})
              </button>
            </div>
          )}

          {isPt && (
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300">
              <input
                type="checkbox"
                checked={includeEnglishNews}
                onChange={(e) => setIncludeEnglishNews(e.target.checked)}
                className="accent-[var(--team-primary)]"
              />
              {t("news.includeEnglish")}
            </label>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-56 animate-pulse rounded-2xl bg-slate-900" />
          ))}
        </div>
      ) : isError ? (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center">
          <p className="text-sm text-rose-200">{t("common.error")}</p>
          <button
            type="button"
            onClick={() => refetch()}
            className="mt-3 rounded-xl bg-slate-800 px-4 py-2 text-xs font-semibold text-white"
          >
            {t("common.retry")}
          </button>
        </div>
      ) : !data?.items.length ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
          {t("news.empty")}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {data.items.map((item) => (
            <a
              key={item.id}
              href={item.url}
              target="_blank"
              rel="noreferrer"
              className="group flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/75 transition hover:border-slate-600"
            >
              {item.image_url ? (
                <img
                  src={item.image_url}
                  alt={item.title}
                  className="h-44 w-full object-cover transition duration-300 group-hover:scale-[1.02]"
                  loading="lazy"
                />
              ) : (
                <div className="flex h-44 items-center justify-center bg-slate-800/70">
                  <Newspaper className="h-10 w-10 text-slate-600" />
                </div>
              )}
              <div className="flex flex-1 flex-col justify-between p-4">
                <div>
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300 uppercase">
                      {item.language}
                    </span>
                    <span className="text-slate-400">{item.source}</span>
                    <span className="text-slate-500">
                      {formatRelativeDate(item.published_at, i18n.language)}
                    </span>
                  </div>
                  <h2 className="text-base font-bold text-white group-hover:text-[var(--team-accent)]">
                    {item.title}
                  </h2>
                  <p className="mt-2 line-clamp-3 text-xs text-slate-400">{item.description}</p>
                </div>

                <div className="mt-4 flex items-center justify-between pt-2 text-xs font-semibold text-[var(--team-accent)]">
                  <span>{t("news.readMore")}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </div>
              </div>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
