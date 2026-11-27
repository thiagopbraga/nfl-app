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
