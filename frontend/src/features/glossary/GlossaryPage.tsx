import { useQuery } from "@tanstack/react-query";
import { BookOpen, Search } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { fetchGlossary } from "../../services/api";

const CATEGORIES = ["all", "rules", "scoring", "positions", "penalties", "playoffs"] as const;

export function GlossaryPage() {
  const { t, i18n } = useTranslation();
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("all");
  const [query, setQuery] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["glossary", i18n.language, category, query],
    queryFn: () =>
      fetchGlossary({
        lang: i18n.language,
        category: category === "all" ? undefined : category,
        q: query.trim() || undefined,
      }),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-white sm:text-3xl">
            <BookOpen className="h-7 w-7 text-[var(--team-accent)]" />
            {t("glossary.title")}
          </h1>
          <p className="mt-1 text-sm text-slate-400">{t("glossary.subtitle")}</p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("glossary.searchPlaceholder")}
            className="w-full rounded-xl border border-slate-700 bg-slate-900 py-2 pr-3 pl-9 text-sm text-white placeholder-slate-500 focus:border-[var(--team-accent)] focus:outline-none"
          />
        </div>
      </div>

      {/* Category Pills */}
      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              category === cat
                ? "bg-[var(--team-primary)] text-[var(--team-contrast)]"
                : "border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-600"
            }`}
          >
            {t(`glossary.cat_${cat}`)}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-36 animate-pulse rounded-2xl bg-slate-900" />
          ))}
        </div>
      ) : !data?.items.length ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
          {t("glossary.empty")}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.items.map((item) => (
            <article
              key={item.id}
              className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-white">{item.term}</h2>
                <span className="rounded-lg bg-slate-800 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--team-accent)]">
                  {t(`glossary.cat_${item.category}`)}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-slate-300">{item.definition}</p>
              <div className="mt-3 rounded-xl bg-slate-950/70 p-3 text-xs text-slate-400">
                <span className="font-bold text-slate-200">{t("glossary.example")}: </span>
                {item.example}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
