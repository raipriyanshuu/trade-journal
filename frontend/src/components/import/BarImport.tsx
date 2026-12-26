import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { useReference } from "../../lib/useReference";

const FIELDS: [string, string, RegExp][] = [
  ["timestamp", "Time *", /^(date ?time|time ?stamp|time|date|datetime)$/i],
  ["open", "Open *", /^o(pen)?$/i],
  ["high", "High *", /^h(igh)?$/i],
  ["low", "Low *", /^l(ow)?$/i],
  ["close", "Close *", /^c(lose)?$/i],
  ["volume", "Volume", /^v(ol(ume)?)?$/i],
];
const TZ = ["America/New_York", "America/Chicago", "Asia/Kolkata", "Europe/London", "UTC"];
// Must match backend TIMEFRAMES (app/models/bar.py).
const TIMEFRAMES: [string, string][] = [
  ["1s", "1 second"], ["5s", "5 seconds"], ["10s", "10 seconds"], ["15s", "15 seconds"], ["30s", "30 seconds"],
  ["1m", "1 minute"], ["2m", "2 minutes"], ["3m", "3 minutes"], ["5m", "5 minutes"], ["10m", "10 minutes"],
  ["15m", "15 minutes"], ["30m", "30 minutes"], ["45m", "45 minutes"], ["1h", "1 hour"], ["2h", "2 hours"],
  ["3h", "3 hours"], ["4h", "4 hours"], ["1D", "1 day"], ["1W", "1 week"],
];
const TF_KEYS = new Set(TIMEFRAMES.map(([k]) => k));

/** TradingView names exports "EXCHANGE_SYMBOL, TF.csv", e.g. "NYMEX_CL1!, 1.csv",
 *  "CME_MINI_MES1!, 5.csv", "COMEX_MGC1!, 60.csv", "MCX_CRUDEOIL1!, 1D.csv". */
function parseTradingViewName(name: string): { symbol?: string; timeframe?: string } {
  const base = name.replace(/\.csv$/i, "").replace(/\s*\(\d+\)$/, "").trim();
  const m = base.match(/^(.*?),\s*(\d+)([SDWM]?)$/i);
  if (!m) return {};
  const symbol = (m[1].split(/[_:]/).pop() ?? "").replace(/\d*!$/, "").toUpperCase() || undefined;
  const n = Number(m[2]);
  const unit = m[3].toUpperCase();
  let tf: string | undefined;
  if (unit === "") tf = n >= 60 && n % 60 === 0 ? `${n / 60}h` : `${n}m`;
  else if (unit === "S") tf = `${n}s`;
  else if (unit === "D" || unit === "W") tf = `${n}${unit}`;
  return { symbol, timeframe: tf && TF_KEYS.has(tf) ? tf : undefined };
}

export default function BarImport() {
  const { instruments } = useReference({ allBooks: true });
  const [file, setFile] = useState<File | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [map, setMap] = useState<Record<string, string>>({});
  const [instrumentId, setInstrumentId] = useState<number | "">("");
  const [timeframe, setTimeframe] = useState("auto");
  const [unixTime, setUnixTime] = useState(false);
  const [warn, setWarn] = useState<string[]>([]);
  const [tz, setTz] = useState("America/New_York");
  const [dtFormat, setDtFormat] = useState("auto");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [coverage, setCoverage] = useState<Awaited<ReturnType<typeof api.barCoverage>>>([]);

  const loadCoverage = () => api.barCoverage().then(setCoverage);
  useEffect(() => { loadCoverage(); }, []);

  async function onFile(f: File) {
    setFile(f);
    setMsg(null);
    setErr(null);
    setWarn([]);
    const prev = await api.previewImport(f);
    setHeaders(prev.headers);
    const auto: Record<string, string> = {};
    for (const [field, , re] of FIELDS) {
      const hit = prev.headers.find((h) => re.test(h.trim()));
      if (hit) auto[field] = hit;
    }
    setMap(auto);
    const first = prev.rows[0]?.[auto.timestamp ?? ""] ?? "";
    setUnixTime(/^\d{9,13}(\.\d+)?$/.test(String(first).trim()));
    const tv = parseTradingViewName(f.name);
    setTimeframe(tv.timeframe ?? "auto");
    const inst = tv.symbol && instruments.find((i) => i.symbol_root.toUpperCase() === tv.symbol);
    if (inst) setInstrumentId(inst.id);
  }

  async function run() {
    if (!file || !instrumentId) {
      setErr("Pick a file and an instrument.");
      return;
    }
    setBusy(true);
    setErr(null);
    setMsg(null);
    setWarn([]);
    try {
      const r = await api.importBars(file, {
        instrument_id: Number(instrumentId), timeframe, column_map: map, datetime_format: dtFormat, file_timezone: tz,
      });
      const span = r.first && r.last ? ` · ${r.first.slice(0, 16).replace("T", " ")} → ${r.last.slice(0, 16).replace("T", " ")} UTC` : "";
      const shared = r.shared_with.length ? ` · also used for ${r.shared_with.join(", ")} trades` : "";
      const text = `${r.symbol} ${r.timeframe}: imported ${r.imported} bars · ${r.skipped} already present${span}${shared}`;
      if (r.failed > 0) {
        setErr(`${text} · ${r.failed} rows couldn't be read`);
        setWarn(r.errors.slice(0, 3));
      } else setMsg(text);
      loadCoverage();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(instId: number, tf: string) {
    if (!confirm(`Delete all ${tf} bars for this instrument?`)) return;
    await api.deleteBars(instId, tf);
    loadCoverage();
  }

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="card p-4 space-y-4">
        <p className="text-sm text-ink-muted">
          Export bars as CSV from TradingView (chart menu &rarr; <em>Download chart data</em>) or any platform, any timeframe.
          Bars power the trade replay chart and MAE/MFE analysis (MAE/MFE uses 5m or finer). A TradingView file name fills in the
          instrument and timeframe for you. Full-size and micro contracts share charts (CL bars also chart MCL trades).
          Re-importing the same file is safe &mdash; existing bars are skipped.
        </p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div>
            <label className="label">CSV file</label>
            <input type="file" accept=".csv,text/csv" className="text-sm" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </div>
          <div>
            <label className="label">Instrument</label>
            <select className="input" value={instrumentId} onChange={(e) => setInstrumentId(Number(e.target.value))}>
              <option value="">Select&hellip;</option>
              {instruments.map((i) => <option key={i.id} value={i.id}>{i.symbol_root}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Timeframe</label>
            <select className="input" value={timeframe} onChange={(e) => setTimeframe(e.target.value)}>
              <option value="auto">Auto (from the file)</option>
              {TIMEFRAMES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </div>
          <div>
            <label className="label">File time zone</label>
            <select className="input" value={tz} onChange={(e) => setTz(e.target.value)} disabled={unixTime}>
              {TZ.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            {unixTime && <p className="text-[11px] text-ink-faint mt-1">Times are Unix timestamps (always UTC), so no time zone is needed.</p>}
          </div>
        </div>

        {headers.length > 0 && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
              {FIELDS.map(([field, label]) => (
                <div key={field} className="flex items-center gap-2">
                  <span className="text-xs text-ink-muted w-16">{label}</span>
                  <select className="input" value={map[field] ?? ""} onChange={(e) => setMap((m) => ({ ...m, [field]: e.target.value }))}>
                    <option value="">&mdash;</option>
                    {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                </div>
              ))}
            </div>
            <div className="flex items-end gap-2">
              <div>
                <label className="label">Date/time format (or "auto")</label>
                <input className="input !w-56 font-mono" value={dtFormat} onChange={(e) => setDtFormat(e.target.value)} />
              </div>
              <button className="btn-primary" onClick={run} disabled={busy}>{busy ? "Importing…" : "Import bars"}</button>
            </div>
          </>
        )}
        {msg && <p className="text-sm text-pos">{msg}</p>}
        {err && <p className="text-sm text-neg">{err}</p>}
        {warn.length > 0 && (
          <ul className="text-xs text-ink-muted list-disc ml-5">{warn.map((w) => <li key={w}>{w}</li>)}</ul>
        )}
      </div>

      <div className="card overflow-x-auto">
        <div className="px-3 py-2 text-sm font-medium border-b border-card-border">Bar coverage</div>
        {coverage.length === 0 ? <p className="p-4 text-sm text-ink-faint">No bars imported yet.</p> : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-ink-faint border-b border-card-border">
                {["Instrument", "Timeframe", "Bars", "From (UTC)", "To (UTC)", ""].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {coverage.map((c) => (
                <tr key={`${c.instrument_id}-${c.timeframe}`} className="border-b border-card-border/40">
                  <td className="px-3 py-2 font-mono">{c.symbol}</td>
                  <td className="px-3 py-2">{c.timeframe}</td>
                  <td className="px-3 py-2 font-mono">{c.bars.toLocaleString()}</td>
                  <td className="px-3 py-2 text-ink-muted">{c.first?.slice(0, 16).replace("T", " ")}</td>
                  <td className="px-3 py-2 text-ink-muted">{c.last?.slice(0, 16).replace("T", " ")}</td>
                  <td className="px-3 py-2 text-right"><button className="btn-ghost !py-0.5 text-xs text-neg" onClick={() => remove(c.instrument_id, c.timeframe)}>Delete</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
