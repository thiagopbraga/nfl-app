export function formatGameDateTime(dateUtc: string, lang: string): string {
  if (!dateUtc) return "";
  const date = new Date(dateUtc);
  if (Number.isNaN(date.getTime())) return dateUtc;

  const locale = lang.toLowerCase().startsWith("pt") ? "pt-BR" : "en-US";
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: locale === "en-US",
    timeZoneName: "short",
  }).format(date);
}

export function formatDayGroupHeader(dateUtc: string, lang: string): string {
  if (!dateUtc) return "";
  const date = new Date(dateUtc);
  if (Number.isNaN(date.getTime())) return dateUtc;

  const locale = lang.toLowerCase().startsWith("pt") ? "pt-BR" : "en-US";
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "2-digit",
    month: "long",
  }).format(date);
}

export function getLocalDayKey(dateUtc: string): string {
  const date = new Date(dateUtc);
  if (Number.isNaN(date.getTime())) return "unknown";
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatRelativeDate(dateIso: string, lang: string): string {
  if (!dateIso) return "";
  const date = new Date(dateIso);
  if (Number.isNaN(date.getTime())) return "";
  const locale = lang.toLowerCase().startsWith("pt") ? "pt-BR" : "en-US";
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: locale === "en-US",
  }).format(date);
}

export function formatCalendarDate(dateStr: string, lang: string): string {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  const [y, m, d] = parts.map(Number);
  if (!y || !m || !d) return dateStr;
  const date = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const locale = lang.toLowerCase().startsWith("pt") ? "pt-BR" : "en-US";
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function formatWeekLabel(label: string, lang: string): string {
  if (!label) return "";
  const isPt = lang.toLowerCase().startsWith("pt");
  if (!isPt) return label;
  return label
    .replace(/^Preseason Week\s+/i, "Pré-temporada Semana ")
    .replace(/^Week\s+/i, "Semana ")
    .replace(/^Wild Card$/i, "Wild Card (Repescagem)")
    .replace(/^Divisional Round$/i, "Semifinais de Conferência")
    .replace(/^Conference Championship$/i, "Finais de Conferência");
}

export function formatNflPct(pct: number): string {
  if (pct >= 1) return "1.000";
  if (pct <= 0) return ".000";
  return pct.toFixed(3).replace(/^0/, "");
}
