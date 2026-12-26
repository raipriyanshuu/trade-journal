import { useEffect, useRef, useState } from "react";
import {
  ColorType, createChart, CrosshairMode, IChartApi, ISeriesApi, LineStyle, SeriesMarkerPosition, SeriesMarkerShape,
  UTCTimestamp,
} from "lightweight-charts";
import { Link } from "react-router-dom";
import { api, ReplayData } from "../../lib/api";
import { useTheme } from "../../lib/theme";
import ChartDrawings, { DRAW_COLORS, Drawing, Tool } from "./ChartDrawings";

/** "#22c58b" -> "rgba(34,197,139,a)" */
function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const LINE_STYLES = [LineStyle.Solid, LineStyle.Dotted, LineStyle.Dashed];

const TOOLS: { key: Tool; label: string; title: string }[] = [
  { key: "cursor", label: "↖", title: "Move / zoom the chart" },
  { key: "line", label: "╱", title: "Trend line (drag)" },
  { key: "hline", label: "—", title: "Horizontal line (click)" },
  { key: "box", label: "▭", title: "Box (drag)" },
  { key: "circle", label: "◯", title: "Circle (drag)" },
  { key: "erase", label: "⌫", title: "Eraser: click a drawing to delete it" },
];

function readVwapPref(): boolean {
  try { return localStorage.getItem("tj.replay.vwap") !== "0"; } catch { return true; }
}

export default function ReplayChart({ tradeId, drawings: initial = [] }: { tradeId: number; drawings?: Drawing[] }) {
  const el = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<ReplayData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);
  const [fetchErr, setFetchErr] = useState<string | null>(null);
  const autoTried = useRef(false);
  const { c } = useTheme();
  const [chartApi, setChartApi] = useState<{ chart: IChartApi; series: ISeriesApi<"Candlestick"> } | null>(null);
  const [tool, setTool] = useState<Tool>("cursor");
  const [color, setColor] = useState(DRAW_COLORS[0]);
  const [drawings, setDrawings] = useState<Drawing[]>(initial);
  const [showVwap, setShowVwap] = useState(readVwapPref);
  const saveTimer = useRef<number | undefined>(undefined);
  const [saveState, setSaveState] = useState<"" | "saving" | "saved" | "error">("");

  useEffect(() => { setDrawings(initial); }, [tradeId]);

  function changeDrawings(next: Drawing[]) {
    setDrawings(next);
    setSaveState("saving");
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      api.saveDrawings(tradeId, next).then(() => setSaveState("saved")).catch(() => setSaveState("error"));
    }, 400);
  }

  function toggleVwap() {
    const v = !showVwap;
    setShowVwap(v);
    try { localStorage.setItem("tj.replay.vwap", v ? "1" : "0"); } catch { /* storage unavailable */ }
  }

  const load = () => api.replay(tradeId).then(setData).catch((e) => setErr((e as Error).message));

  async function fetchChart(force = false) {
    setFetching(true);
    setFetchErr(null);
    try {
      await api.fetchTradeBars(tradeId, force);
      await load();
    } catch (e) {
      setFetchErr((e as Error).message.replace(/^\d+:\s*/, ""));
    } finally {
      setFetching(false);
    }
  }

  useEffect(() => {
    autoTried.current = false;
    load();
  }, [tradeId]);

  // No chart yet but a delayed one is available: fetch it automatically, once.
  useEffect(() => {
    if (data && data.candles.length === 0 && data.can_fetch && data.fetch_enabled && !autoTried.current) {
      autoTried.current = true;
      fetchChart();
    }
  }, [data]);

  useEffect(() => {
    if (!el.current || !data || data.candles.length === 0) return;
    const chart = createChart(el.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: c.card }, textColor: c.muted, fontSize: 11 },
      grid: { vertLines: { color: c.grid }, horzLines: { color: c.grid } },
      rightPriceScale: { borderColor: c.border },
      timeScale: { borderColor: c.border, timeVisible: true, secondsVisible: false },
      crosshair: { mode: CrosshairMode.Normal },
    });
    const series = chart.addCandlestickSeries({
      upColor: c.pos, downColor: c.neg, borderVisible: false,
      wickUpColor: c.pos, wickDownColor: c.neg,
    });
    const candles = data.candles.map((k) => ({
      time: k.time as UTCTimestamp, open: k.open, high: k.high, low: k.low, close: k.close,
    }));
    series.setData(candles);

    // Session VWAP (anchored at the trading-day start when the bars cover it).
    if (showVwap && data.vwap?.length) {
      const vw = chart.addLineSeries({
        color: c.warn, lineWidth: 2, lastValueVisible: true, priceLineVisible: false,
        crosshairMarkerVisible: false, title: "VWAP",
      });
      vw.setData(data.vwap.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
    }

    // Volume bars along the bottom (own scale), when the data has volume.
    if (data.candles.some((k) => (k.volume ?? 0) > 0)) {
      series.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.24 } });
      const vol = chart.addHistogramSeries({
        priceScaleId: "vol", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false,
      });
      chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
      vol.setData(data.candles.map((k) => ({
        time: k.time as UTCTimestamp, value: k.volume ?? 0,
        color: alpha(k.close >= k.open ? c.pos : c.neg, 0.55),
      })));
    }

    // Snap each fill onto the candle that contains it (markers need a data point).
    const times = candles.map((c) => c.time as number);
    const snap = (t: number) => {
      let best = times[0];
      for (const ct of times) if (ct <= t) best = ct;
      return best as UTCTimestamp;
    };
    const fills = [...data.fills].sort((a, b) => a.time - b.time);

    // Dashed path from entry to exit through every fill (one point per candle).
    const path = new Map<number, number>();
    for (const f of fills) if (!f.missed) path.set(snap(f.time) as number, f.price);
    if (path.size >= 2) {
      const pathSeries = chart.addLineSeries({
        color: c.accentSoft, lineWidth: 1, lineStyle: LineStyle.Dashed, lastValueVisible: false,
        priceLineVisible: false, crosshairMarkerVisible: false,
      });
      pathSeries.setData([...path.entries()].map(([time, value]) => ({ time: time as UTCTimestamp, value })));
    }

    // Each fill is its own tiny invisible series so the arrow sits at the exact
    // fill price ("inBar") instead of under/over the candle.
    for (const f of fills) {
      const t = snap(f.time);
      const color = f.missed ? c.warn : f.matched === false ? c.warn : f.side === "buy" ? c.pos : c.neg;
      const s = chart.addLineSeries({
        lineVisible: false, pointMarkersVisible: false, lastValueVisible: false,
        priceLineVisible: false, crosshairMarkerVisible: false,
      });
      s.setData([{ time: t, value: f.price }]);
      const label = f.missed
        ? `missed ${f.side} @ ${f.price}`
        : `${f.is_entry ? "IN" : "OUT"} ${f.side} ${f.quantity} @ ${f.price}${f.matched === false ? " ⚠" : ""}`;
      s.setMarkers([{
        time: t, position: "inBar" as SeriesMarkerPosition, color,
        shape: (f.missed ? "circle" : f.side === "buy" ? "arrowUp" : "arrowDown") as SeriesMarkerShape,
        text: label,
      }]);
    }
    for (const l of data.lines) {
      series.createPriceLine({
        price: l.price, color: l.color, lineWidth: 1, lineStyle: LINE_STYLES[l.style] ?? LineStyle.Dashed,
        axisLabelVisible: true, title: l.title,
      });
    }
    chart.timeScale().fitContent();
    setChartApi({ chart, series });
    return () => {
      setChartApi(null);
      chart.remove();
    };
  }, [data, c, showVwap]);

  if (err) return <p className="text-neg text-sm">{err}</p>;
  if (!data) return <p className="text-ink-faint text-sm">Loading chart&hellip;</p>;
  if (data.candles.length === 0) {
    return (
      <div className="bg-bg-soft rounded-lg p-6 text-center text-sm text-ink-muted space-y-2">
        {fetching ? (
          <p>Fetching the delayed {data.symbol} chart from Yahoo Finance&hellip;</p>
        ) : data.can_fetch && data.fetch_enabled ? (
          <>
            <p>{fetchErr ?? "No chart stored for this trade yet."}</p>
            <button className="btn-primary" onClick={() => fetchChart()}>Fetch delayed chart</button>
          </>
        ) : data.can_fetch ? (
          <p>
            Turn on delayed charts in{" "}
            <Link to="/settings?tab=market" className="text-accent-soft hover:underline">Settings &rarr; Market data</Link>{" "}
            to load this {data.symbol} chart automatically, or import bars in{" "}
            <Link to="/data" className="text-accent-soft hover:underline">Import / Export &rarr; Bar data</Link>.
          </p>
        ) : (
          <p>
            No bar data covers this trade yet. Import bars (any timeframe, e.g. a TradingView CSV) for {data.symbol} in{" "}
            <Link to="/data" className="text-accent-soft hover:underline">Import / Export &rarr; Bar data</Link> to replay it and get MAE/MFE.
          </p>
        )}
      </div>
    );
  }

  const ex = data.excursion;
  const fromYahoo = data.sources.includes("yahoo");
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5 mb-2">
        <div className="flex p-0.5 bg-bg-soft rounded-lg border border-card-border">
          {TOOLS.map((t) => (
            <button key={t.key} title={t.title} aria-label={t.title} onClick={() => setTool(t.key)}
              className={`w-8 h-7 rounded-md text-sm leading-none ${tool === t.key ? "bg-accent/25 text-ink" : "text-ink-muted hover:text-ink"}`}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex gap-1 px-1">
          {DRAW_COLORS.map((col) => (
            <button key={col} aria-label={`Colour ${col}`} onClick={() => setColor(col)}
              className={`w-4 h-4 rounded-full ${color === col ? "ring-2 ring-offset-1 ring-offset-card ring-ink" : ""}`}
              style={{ background: col }} />
          ))}
        </div>
        <button className="btn-ghost !py-1 !px-2 text-xs" disabled={!drawings.length} onClick={() => changeDrawings(drawings.slice(0, -1))}>Undo</button>
        <button className="btn-ghost !py-1 !px-2 text-xs" disabled={!drawings.length}
          onClick={() => confirm("Remove all drawings on this chart?") && changeDrawings([])}>Clear</button>
        <button onClick={toggleVwap} title={data.vwap_from_session_open === false ? "VWAP from the first bar shown (session start not stored)" : "Session VWAP"}
          className={`btn !py-1 !px-2.5 text-xs ${showVwap ? "bg-warn/15 text-warn" : "bg-card-hover text-ink-faint"}`}>
          VWAP{showVwap && data.vwap_from_session_open === false ? "*" : ""}
        </button>
        <span className="text-[11px] text-ink-faint ml-auto">
          {saveState === "saving" ? "saving…" : saveState === "saved" ? "drawings saved" : saveState === "error" ? "couldn't save drawings" : ""}
        </span>
      </div>
      <div className="relative h-[380px] w-full rounded-lg overflow-hidden">
        <div ref={el} className="absolute inset-0" />
        <ChartDrawings chart={chartApi?.chart ?? null} series={chartApi?.series ?? null}
          times={data.candles.map((k) => k.time)} drawings={drawings} onChange={changeDrawings} tool={tool} color={color} />
      </div>
      {data.fill_warnings.length > 0 && (
        <div className="mt-3 rounded-lg border border-warn/40 bg-warn/10 p-3 text-sm">
          <div className="font-medium text-warn mb-1">&#9888; Fill prices don&rsquo;t match the chart at the logged times</div>
          <ul className="list-disc ml-5 space-y-0.5 text-ink-muted">
            {data.fill_warnings.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
          <p className="text-xs text-ink-faint mt-1">Fix the times under Executions (Edit) and the chart, MAE/MFE and time-of-day stats update automatically.</p>
        </div>
      )}
      <div className="flex flex-wrap gap-x-6 gap-y-1 mt-3 text-sm">
        <span className="text-ink-faint">
          {showVwap && data.vwap_from_session_open === false && <>VWAP* from the first bar shown &middot; </>}
          {data.bars_symbol && data.bars_symbol !== data.symbol && <>{data.bars_symbol} chart &middot; </>}
          {data.timeframe} bars &middot; times in {data.tz}
          {fromYahoo && <> &middot; Yahoo Finance (delayed, continuous front-month)</>}
          {data.can_fetch && data.fetch_enabled && (
            <button className="ml-2 text-accent-soft hover:underline" onClick={() => fetchChart(true)} disabled={fetching}>
              {fetching ? "refreshing…" : "refresh"}
            </button>
          )}
        </span>
        {ex && (
          <>
            <span>MFE <span className="font-mono text-pos">{ex.mfe_points} pts{ex.mfe_r !== null ? ` · ${ex.mfe_r.toFixed(2)}R` : ""}</span></span>
            <span>MAE <span className="font-mono text-neg">{ex.mae_points} pts{ex.mae_r !== null ? ` · ${ex.mae_r.toFixed(2)}R` : ""}</span></span>
            {ex.captured_pct !== null && (
              <span>Captured <span className="font-mono text-accent-soft">{ex.captured_pct}%</span> of the move</span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
