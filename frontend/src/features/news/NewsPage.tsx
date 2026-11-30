import { useMutation } from "@tanstack/react-query";
import { ExternalLink, Languages, Newspaper, Sparkles } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { fetchNews, translateNews } from "../../services/api";
import { usePreferencesStore } from "../../store/usePreferencesStore";
import type { NewsItem, TranslateNewsResponse } from "../../types/nfl";
import { formatRelativeDate } from "../../utils/formatDate";

function NewsArticleCard({ item }: { item: NewsItem }) {
  const { t, i18n } = useTranslation();
  const [translation, setTranslation] = useState<TranslateNewsResponse | null>(null);

  const mutation = useMutation({
    mutationFn: () =>
      translateNews({
        article_id: item.id,
        title: item.title,
        description: item.description,
        url: item.url,
      }),
    onSuccess: (res) => setTranslation(res),
  });

  const canTranslate = item.language === "en";

  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/75 transition hover:border-slate-600">
      <a href={item.url} target="_blank" rel="noreferrer" className="group block">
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
      </a>

      <div className="flex flex-1 flex-col justify-between p-4">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300 uppercase">
              {item.language}
            </span>
            <span className="text-slate-400">{item.source}</span>
            <span className="text-slate-500">
              {formatRelativeDate(item.published_at, i18n.language)}
            </span>
          </div>

          <a href={item.url} target="_blank" rel="noreferrer" className="block">
            <h2 className="text-base font-bold text-white hover:text-[var(--team-accent)]">
              {translation ? translation.translated_title : item.title}
            </h2>
          </a>

          <p className="line-clamp-3 text-xs text-slate-400">
            {translation ? translation.summary_pt : item.description}
          </p>

          {mutation.isError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              {t("news.translateError")}
            </div>
          )}

          {translation && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
              <div className="mb-1.5 flex items-center justify-between gap-2 font-bold text-emerald-300">
                <span className="inline-flex items-center gap-1">
                  <Sparkles className="h-3.5 w-3.5" />
                  {t("news.translatedBadge")}
                </span>
                <span className="text-[10px] font-medium text-emerald-200/80">
                  {translation.provider}
                  {translation.cached ? ` • ${t("news.cachedBadge")}` : ""}
                </span>
              </div>
              {translation.key_points.length > 0 && (
                <ul className="list-disc space-y-1 pl-4 text-slate-200">
                  {translation.key_points.map((pt, idx) => (
                    <li key={idx}>{pt}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3">
          {canTranslate && !translation ? (
            <button
              type="button"
              onClick={() => mutation.mutate()}
              disabled={mutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/90 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:border-[var(--team-accent)] hover:text-white disabled:opacity-60"
            >
              <Languages className="h-3.5 w-3.5 text-[var(--team-accent)]" />
              {mutation.isPending ? t("news.translating") : t("news.translateBtn")}
            </button>
          ) : (
            <span />
          )}

          <a
            href={item.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--team-accent)] hover:underline"
          >
            <span>{t("news.readMore")}</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </article>
  );
}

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
            <NewsArticleCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
