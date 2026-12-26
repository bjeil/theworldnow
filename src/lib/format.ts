const intFmt = new Intl.NumberFormat("en-US");

export function fmtInt(n: number): string {
  return intFmt.format(Math.floor(n));
}

export function fmtBig(n: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  if (a >= 1e12) return `${sign}${(a / 1e12).toFixed(2)}T`;
  if (a >= 1e9) return `${sign}${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${sign}${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e4) return `${sign}${intFmt.format(Math.round(a))}`;
  return `${sign}${intFmt.format(Math.floor(a))}`;
}

export function fmtCompact(n: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  if (a >= 1e12) return `${sign}${(a / 1e12).toFixed(1)}T`;
  if (a >= 1e9) return `${sign}${(a / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${sign}${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${sign}${(a / 1e3).toFixed(1)}k`;
  return `${sign}${Math.round(a)}`;
}

export function fmtRate(n: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  if (a >= 1000) return `${sign}${intFmt.format(Math.floor(a))}`;
  if (a >= 1) return `${sign}${a.toFixed(1)}`;
  if (a >= 0.01) return `${sign}${a.toFixed(2)}`;
  if (a === 0) return "0";
  return `${sign}${a.toFixed(3)}`;
}

export function fmtSignedRate(n: number): string {
  if (Math.abs(n) < 0.05) return "0/s";
  const sign = n >= 0 ? "+" : "−";
  const a = Math.abs(n);
  if (a >= 1000) return `${sign}${intFmt.format(Math.round(a))}/s`;
  if (a >= 10) return `${sign}${Math.round(a)}/s`;
  return `${sign}${a.toFixed(1)}/s`;
}

export function fmtPersonHours(n: number): string {
  return `${fmtBig(n)} person-hrs`;
}

export function fmtPct(x: number): string {
  const pct = x * 100;
  if (pct >= 10) return `${pct.toFixed(1)}%`;
  if (pct >= 1) return `${pct.toFixed(1)}%`;
  return `${pct.toFixed(2)}%`;
}

export function fmtUtcTime(utcMs: number): string {
  const d = new Date(utcMs);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm} UTC`;
}

const timeFmts = new Map<string, Intl.DateTimeFormat>();

export function fmtLocalTime(utcMs: number, tzid: string): string {
  let f = timeFmts.get(tzid);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", {
      timeZone: tzid,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    timeFmts.set(tzid, f);
  }
  return f.format(new Date(utcMs));
}
