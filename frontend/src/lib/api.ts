// Tiny typed fetch wrapper around the local backend API.

export interface Instrument {
  id: number;
  symbol_root: string;
  display_name: string;
  exchange: string;
  currency: string;
  point_value: string;
  tick_size: string;
  lot_size: string;
  asset_class: string;
  segment: "futures" | "options";
  quantity_unit: string;
  session_timezone: string;
  session_definitions: Record<string, unknown>;
  active: boolean;
  verified: boolean;
}

export interface Account {
  id: number;
  name: string;
  platform: string | null;
  type: string;
  currency: string;
  starting_balance: string;
  active: boolean;
  is_demo: boolean;
  account_size: string | null;
  profit_target: string | null;
  daily_loss_limit: string | null;
  max_drawdown_type: string | null;
  max_drawdown_amount: string | null;
  consistency_pct: string | null;
  min_trading_days: number | null;
  max_contracts: number | null;
  firm: string | null;
  prop_status: string | null;
  prop_start_date: string | null;
  drawdown_lock_at: string | null;
}

export interface RCSegment { name: string; grade: string | null; cells: Record<string, string>; comment: string }
export interface RCColumn { name: string; options: string[] }
export interface ReportCardConfig { segments: string[]; columns: RCColumn[]; reminders: string[] }
export interface ReportCardTrade extends TradeSummary { notes: string; attachments: AttachmentRow[] }
export interface ReportCardFields {
  goal: string; goal_result: string | null; segments: RCSegment[]; overview: string; easiest_money: string;
  grade: string | null; learned: string; changes: string; goal_tomorrow: string;
}
export interface ReportCard extends ReportCardFields {
  date: string; exists: boolean; goal_streak: number;
  carried_over: { text: string; date: string; from: string } | null;
  trades: ReportCardTrade[]; net: Record<string, number>; prev_card: string | null; next_card: string | null;
}
export interface RCDay { date: string; has_card: boolean; grade: string | null; goal: string; goal_result: string | null; net: Record<string, number>; trades: number }
export interface RCStats {
  goal: { hit: number; partly: number; missed: number; rated: number; hit_rate: number | null };
  segments: { name: string; days: number; avg: number; grade: string }[];
  grades: { grade: string; days: number; avg_net: Record<string, number> }[];
  cards: number;
}

export type PropLevel = "ok" | "caution" | "warning" | "danger" | "breached";
export interface PropRule {
  key: string; label: string; used: number | null; level: PropLevel;
  value: number | null; limit: number | null;
}
export interface PropDay {
  date: string; balance: number; floor: number | null; day_net: number; low: number;
  trades: number; payout: number | null; target: number | null;
}
export interface PropEval {
  start_balance: number; balance: number; profit: number; target: number | null;
  target_remaining: number | null; target_pct: number | null;
  floor: number | null; distance_to_floor: number | null; drawdown_type: string | null;
  today: string; today_net: number; daily_left: number | null; can_lose_today: number | null;
  consistency_pct: number | null; best_day: number | null; trading_days: number;
  max_contracts_used: number; period_start: string | null; trades: number;
  rules: PropRule[]; worst_level: PropLevel;
  breaches: { date: string; rule: string; detail: string }[];
  suggested_status: string; status: string; history?: PropDay[];
}
export interface LedgerTotals { costs: number; payouts: number; net: number }
export interface LedgerEntry { id: number; account_id: number; entry_date: string; kind: string; amount: number; note: string }
export interface PropAccountStatus {
  account: Account; status: PropEval; ledger_totals: LedgerTotals; ledger?: LedgerEntry[];
}

export interface DemoStatus {
  present: boolean;
  accounts: number;
  executions: number;
  trades: number;
}

export type Settings = Record<string, unknown>;

export interface Tag {
  id: number;
  name: string;
  category: string;
}

export interface ExecutionRow {
  id: number;
  account_id: number;
  instrument_id: number;
  side: string;
  quantity: string;
  price: string;
  timestamp: string;
  fees: string;
  source: string;
  external_id: string | null;
  time_known: boolean;
  trade_id: number | null;
}

export interface AttachmentRow {
  id: number;
  file_path: string;
  original_name: string | null;
  mime_type: string | null;
  annotations?: Shape[] | null;
}

/** A drawing on a screenshot, in the image's own pixel coordinates. */
export interface Shape {
  id: string;
  type: "pen" | "line" | "arrow" | "box" | "circle" | "text";
  x1?: number; y1?: number; x2?: number; y2?: number;
  points?: [number, number][];
  text?: string;
  color: string;
  size: number;
}

export type NoteType = "mistake" | "lesson" | "idea" | "observation" | "note";

export interface Note {
  id: number;
  title: string;
  body: string;
  note_type: NoteType;
  pinned: boolean;
  note_date: string;
  instrument_id: number | null;
  symbol: string | null;
  trade_id: number | null;
  in_review: boolean;
  review_box: number;
  next_review: string | null;
  mastered: boolean;
  times_reviewed: number;
  times_got_it: number;
  created_at: string;
  updated_at: string;
  attachments: AttachmentRow[];
}

export interface ReviewDue {
  today: string;
  due: Note[];
  stats: { due: number; in_deck: number; mastered: number; learning: number; next_due: string | null };
}

export interface TradeSummary {
  id: number;
  account_id: number;
  account_name: string;
  instrument_id: number;
  symbol: string;
  direction: string;
  trading_date: string;
  open_time: string;
  close_time: string | null;
  status: string;
  max_position_size: string;
  avg_entry: string | null;
  avg_exit: string | null;
  points: string | null;
  gross_pnl: string;
  fees: string;
  net_pnl: string;
  currency: string;
  r_multiple: string | null;
  holding_time_seconds: number | null;
  source: string;
  scenario: string;
  self_rating: number | null;
  pnl_only: boolean;
  time_known: boolean;
  is_demo: boolean;
  result: string;
  tags: Tag[];
  manual_flags: string[]; // mistakes typed in the trade's "Mistake flags" box
  auto_flags: string[]; // live (not dismissed) mistake-engine flags
  // Notion-style journal fields
  dtr: string | null;
  atr: string | null;
  entry_quality: string | null;
  exit_quality: string | null;
  htf_alignment: string | null;
  partial_profit: boolean;
  style: string | null; // Scalp / Intraday / Swing / Positional / custom
  option_type: "call" | "put" | null; // options book: always bought
  playbook: { id: number; name: string; color: string } | null;
  rules_followed: number | null;
  rules_total: number | null;
  outcome: string | null;
  pnl_known: boolean;
  context: string;
  behaviour: string;
  rationale: string;
  take_again: TakeAgain | null;
  key_tag: string | null;
  initial_stop: string | null;
  planned_target: string | null;
  first_entry_price: string | null;
  starred: boolean;
  last_reviewed_at: string | null;
}

/** Would I take this trade again? refine = "with some refinements". */
export type TakeAgain = "yes" | "no" | "refine";
export interface KeyTagCount { tag: string; count: number }

export interface JournalFields {
  dtr?: string | null;
  atr?: string | null;
  entry_quality?: string | null;
  exit_quality?: string | null;
  htf_alignment?: string | null;
  context?: string;
  behaviour?: string;
  rationale?: string;
  take_again?: TakeAgain | null;
  key_tag?: string | null;
  partial_profit?: boolean;
  style?: string | null;
  playbook_id?: number | null;
  rule_ids?: number[];
  option_type?: "call" | "put" | null;
}

export interface MissedTradePayload extends JournalFields {
  account_id: number;
  instrument_id: number;
  direction: string;
  time: string;
  quantity?: string;
  planned_entry?: string | null;
  initial_stop?: string | null;
  planned_target?: string | null;
  scenario?: string;
  notes?: string;
  tag_ids?: number[];
}

export interface Excursion {
  trade_id: number;
  timeframe: string;
  bars: number;
  mfe_points: number;
  mae_points: number;
  mfe_cash: number;
  mae_cash: number;
  mfe_r: number | null;
  mae_r: number | null;
  captured_pct: number | null;
}

export interface ReplayData {
  trade_id: number;
  symbol: string;
  /** Contract whose bars draw the chart (e.g. CL bars for an MCL trade). */
  bars_symbol: string | null;
  timeframe: string | null;
  candles: { time: number; open: number; high: number; low: number; close: number; volume?: number }[];
  fills: {
    time: number; price: number; side: string; quantity: string; is_entry: boolean;
    matched: boolean | null; bar_low: number | null; bar_high: number | null; missed?: boolean;
  }[];
  fill_warnings: string[];
  vwap: { time: number; value: number }[];
  vwap_from_session_open: boolean;
  lines: { price: number; title: string; color: string; style: number }[];
  excursion: Excursion | null;
  tz: string;
  sources: string[];
  can_fetch: boolean;
  fetch_enabled: boolean;
}

export interface TradeDetail extends TradeSummary {
  planned_risk_amount: string | null;
  planned: boolean | null;
  checklist_score: number | null;
  vwap_relation: string;
  entry_location: string;
  notes: string;
  checked_rule_ids: number[];
  drawings: { id: string; type: "line" | "hline" | "box" | "circle"; t1: number; p1: number; t2?: number; p2?: number; color: string }[];
  executions: ExecutionRow[];
  attachments: AttachmentRow[];
}

export interface Leg {
  time: string;
  price: string;
  quantity: string;
}

export interface ManualTradePayload extends JournalFields {
  account_id: number;
  instrument_id: number;
  direction: string;
  entries: Leg[];
  exits: Leg[];
  fees?: string;
  initial_stop?: string | null;
  planned_target?: string | null;
  planned_risk_amount?: string | null;
  scenario?: string;
  planned?: boolean | null;
  checklist_score?: number | null;
  vwap_relation?: string;
  entry_location?: string;
  notes?: string;
  self_rating?: number | null;
  tag_ids?: number[];
  time_known?: boolean;
}

export interface DailySession {
  id: number;
  account_id: number | null;
  instrument_id: number | null;
  trading_date: string;
  htf_read: string;
  prior_day_type: string | null;
  prior_profile_shape: string | null;
  prior_vah: string | null;
  prior_poc: string | null;
  prior_val: string | null;
  on_high: string | null;
  on_low: string | null;
  on_poc: string | null;
  on_vwap: string | null;
  on_range_vs_atr: string | null;
  on_inventory: string | null;
  expected_open_location: string | null;
  levels: { label: string; price: string }[];
  scenarios: Record<string, unknown>[];
  news_events: Record<string, unknown>[];
  actual_opening_type: string | null;
  actual_day_type: string | null;
  scenario_played_out: string | null;
  followed_plan: string | null;
  what_to_repeat: string;
  what_to_change: string;
  mood: number | null;
  sleep: number | null;
  htf_bias: string | null;
  market_context: string;
  readiness: { label: string; done: boolean }[];
  day_grade: string | null;
  key_lesson: string;
  focus_tomorrow: string;
}

export interface TradeFilters {
  date_from?: string;
  date_to?: string;
  account_id?: number;
  instrument_id?: number;
  direction?: string;
  result?: string;
  status?: string;
  scenario?: string;
  source?: string;
  tag_id?: number;
  style?: string; // a style name, or UNASSIGNED_STYLE
  playbook?: string; // playbook id, or "none"
  option_type?: string; // call | put
  starred?: boolean;
  take_again?: string; // yes | no | refine | __none
  key_tag?: string; // a tag, or __none
  include_demo?: boolean;
  sort_by?: string;
  order?: string;
}

/** Style filter value meaning "trades with no style set". */
export const UNASSIGNED_STYLE = "__none";

export interface PlaybookRule {
  id?: number;
  section: string;
  text: string;
  position?: number;
  used_on?: number;
}

export interface PlaybookStats {
  trades: number;
  open: number;
  missed: number;
  wins: number;
  losses: number;
  breakevens: number;
  win_rate: number;
  profit_factor: number | null;
  expectancy: number;
  expectancy_r: number | null;
  avg_win: number;
  avg_loss: number;
  net_by_ccy: Record<string, string>;
  adherence: number | null;
}

export interface BriefStats {
  trades: number; win_rate: number; profit_factor: number | null; expectancy: number;
  expectancy_r: number | null; net_by_ccy: Record<string, string>;
}

export interface Playbook {
  id: number;
  name: string;
  description: string;
  color: string;
  archived: boolean;
  rules: PlaybookRule[];
  sections: string[];
  stats?: PlaybookStats;
}

export interface PlaybookDetail extends Playbook {
  stats: PlaybookStats & {
    largest_win: string; largest_loss: string; max_drawdown: string;
    equity: { id: number; date: string; cumulative: number; drawdown: number }[];
    followed_all: BriefStats; broke_rules: BriefStats;
    per_rule: { rule_id: number; section: string; text: string; followed: number; not_followed: number;
      follow_rate: number | null; win_rate_followed: number | null; win_rate_not_followed: number | null }[];
  };
  trades: TradeSummary[];
}

// Futures / Options book: read-only views of trades are scoped to it.
let SEGMENT = "futures";
export function setApiSegment(s: string) { SEGMENT = s; }
export const currentSegment = () => SEGMENT;
const SCOPED = [
  /^\/api\/analytics\/(dashboard|calendar|breakdown)/,
  /^\/api\/mistakes\/(analytics|drilldown)/,
  /^\/api\/trades(\?|$)/,
  /^\/api\/trades\/starred/,
  /^\/api\/trades\/key-tags/,
  /^\/api\/review\/mae-mfe/,
  /^\/api\/reports(\?|$)/,
  /^\/api\/playbooks(\/\d+)?(\?|$)/,
];
function scoped(path: string, options?: RequestInit): string {
  if ((options?.method ?? "GET") !== "GET" || !SCOPED.some((r) => r.test(path))) return path;
  return `${path}${path.includes("?") ? (path.endsWith("?") ? "" : "&") : "?"}segment=${SEGMENT}`;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(scoped(path, options), {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = body.detail ?? detail;
    } catch {
      /* ignore */
    }
    throw new Error(`${res.status}: ${detail}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<{ status: string; version: string }>("/api/health"),

  // Instruments
  listInstruments: () => request<Instrument[]>("/api/instruments"),
  updateInstrument: (id: number, patch: Partial<Instrument>) =>
    request<Instrument>(`/api/instruments/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  verifyInstrument: (id: number) =>
    request<Instrument>(`/api/instruments/${id}/verify`, { method: "POST" }),
  createInstrument: (data: Partial<Instrument>) =>
    request<Instrument>("/api/instruments", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  // Accounts
  listAccounts: () => request<Account[]>("/api/accounts"),
  createAccount: (data: Partial<Account>) =>
    request<Account>("/api/accounts", { method: "POST", body: JSON.stringify(data) }),
  updateAccount: (id: number, patch: Partial<Account>) =>
    request<Account>(`/api/accounts/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  deleteAccount: (id: number) =>
    request<void>(`/api/accounts/${id}`, { method: "DELETE" }),
  duplicateAccount: (id: number) =>
    request<Account>(`/api/accounts/${id}/duplicate`, { method: "POST" }),

  // Daily Report Card
  reportCard: (d: string) => request<ReportCard>(`/api/report-cards/${d}`),
  saveReportCard: (d: string, body: ReportCardFields) =>
    request<ReportCard>(`/api/report-cards/${d}`, { method: "PUT", body: JSON.stringify(body) }),
  reportCards: (from: string, to: string) =>
    request<{ days: RCDay[]; stats: RCStats }>(`/api/report-cards?date_from=${from}&date_to=${to}`),

  // Prop Tracker
  propAccounts: () =>
    request<{ accounts: PropAccountStatus[]; totals: LedgerTotals & { by_status: Record<string, number>; trading_profit: number } }>(
      "/api/prop/accounts"),
  propAccount: (id: number) => request<PropAccountStatus>(`/api/prop/accounts/${id}`),
  addLedger: (id: number, e: { entry_date: string; kind: string; amount: string; note: string }) =>
    request<LedgerEntry>(`/api/prop/accounts/${id}/ledger`, { method: "POST", body: JSON.stringify(e) }),
  deleteLedger: (entryId: number) => request<void>(`/api/prop/ledger/${entryId}`, { method: "DELETE" }),

  // Settings
  getSettings: () => request<Settings>("/api/settings"),
  updateSettings: (patch: Settings) =>
    request<Settings>("/api/settings", { method: "PUT", body: JSON.stringify(patch) }),

  // Demo
  demoStatus: () => request<DemoStatus>("/api/demo"),
  loadDemo: () => request<Record<string, unknown>>("/api/demo/load", { method: "POST" }),
  clearDemo: () => request<Record<string, unknown>>("/api/demo/clear", { method: "POST" }),

  // Tags
  listTags: (includeArchived = false) =>
    request<Tag[]>(`/api/tags${includeArchived ? "?include_archived=true" : ""}`),
  createTag: (name: string, category: string) =>
    request<Tag>("/api/tags", { method: "POST", body: JSON.stringify({ name, category }) }),
  updateTag: (id: number, patch: { name?: string; category?: string; archived?: boolean }) =>
    request<Tag>(`/api/tags/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  mergeTags: (id: number, intoId: number) =>
    request<Tag>(`/api/tags/${id}/merge/${intoId}`, { method: "POST" }),
  deleteTag: (id: number) => request<void>(`/api/tags/${id}`, { method: "DELETE" }),

  // Journal
  getJournal: (date: string, accountId?: number | null, instrumentId?: number | null) => {
    const qs = new URLSearchParams({ trading_date: date });
    if (accountId) qs.append("account_id", String(accountId));
    if (instrumentId) qs.append("instrument_id", String(instrumentId));
    return request<DailySession | null>(`/api/journal?${qs}`);
  },
  previousJournal: (date: string, accountId?: number | null, instrumentId?: number | null) => {
    const qs = new URLSearchParams({ trading_date: date });
    if (accountId) qs.append("account_id", String(accountId));
    if (instrumentId) qs.append("instrument_id", String(instrumentId));
    return request<DailySession | null>(`/api/journal/previous?${qs}`);
  },
  upsertJournal: (payload: Partial<DailySession> & { trading_date: string }) =>
    request<DailySession>("/api/journal", { method: "PUT", body: JSON.stringify(payload) }),
  bulkTag: (tradeIds: number[], add: number[], remove: number[]) =>
    request<{ updated: number }>("/api/trades/bulk-tag", {
      method: "POST",
      body: JSON.stringify({ trade_ids: tradeIds, add, remove }),
    }),

  bulkStyle: (tradeIds: number[], style: string | null) =>
    request<{ updated: number; style: string | null }>("/api/trades/bulk-style", {
      method: "POST",
      body: JSON.stringify({ trade_ids: tradeIds, style }),
    }),
  listStyles: () => request<string[]>("/api/trades/styles"),

  // Playbooks
  listPlaybooks: (params: { include_archived?: boolean; include_demo?: boolean } = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined) qs.append(k, String(v)); });
    return request<Playbook[]>(`/api/playbooks?${qs}`);
  },
  getPlaybook: (id: number) => request<PlaybookDetail>(`/api/playbooks/${id}`),
  createPlaybook: (body: { name: string; description?: string; color?: string; rules: PlaybookRule[] }) =>
    request<Playbook>("/api/playbooks", { method: "POST", body: JSON.stringify(body) }),
  updatePlaybook: (id: number, body: { name?: string; description?: string; color?: string; archived?: boolean; rules?: PlaybookRule[] }) =>
    request<Playbook>(`/api/playbooks/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  duplicatePlaybook: (id: number) => request<Playbook>(`/api/playbooks/${id}/duplicate`, { method: "POST" }),
  deletePlaybook: (id: number) => request<void>(`/api/playbooks/${id}`, { method: "DELETE" }),
  setTradePlaybook: (tradeId: number, playbookId: number | null, ruleIds: number[]) =>
    request<TradeDetail>(`/api/trades/${tradeId}/playbook`, {
      method: "PUT", body: JSON.stringify({ playbook_id: playbookId, rule_ids: ruleIds }),
    }),
  setStyles: (styles: string[]) =>
    request<string[]>("/api/trades/styles", { method: "PUT", body: JSON.stringify({ styles }) }),

  // Mistakes
  mistakesAnalytics: (filters: Record<string, string | number | boolean | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => { if (v !== undefined && v !== "") qs.append(k, String(v)); });
    return request<any>(`/api/mistakes/analytics?${qs}`);
  },
  listFlags: (tradeId: number) =>
    request<Array<{ id: number; trade_id: number | null; rule_code: string; source: string; details: string; dismissed: boolean; explanation: string }>>(`/api/mistakes/flags?trade_id=${tradeId}`),
  addFlag: (tradeId: number, ruleCode: string, details = "") =>
    request<any>("/api/mistakes/flags", { method: "POST", body: JSON.stringify({ trade_id: tradeId, rule_code: ruleCode, details }) }),
  dismissFlag: (id: number, dismissed: boolean) =>
    request<any>(`/api/mistakes/flags/${id}/dismiss`, { method: "POST", body: JSON.stringify({ dismissed }) }),
  deleteFlag: (id: number) => request<void>(`/api/mistakes/flags/${id}`, { method: "DELETE" }),
  recomputeMistakes: () => request<{ flags: number }>("/api/mistakes/recompute", { method: "POST" }),

  // Analytics
  dashboard: (filters: Record<string, string | number | boolean | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => { if (v !== undefined && v !== "") qs.append(k, String(v)); });
    return request<any>(`/api/analytics/dashboard?${qs}`);
  },
  calendar: (filters: Record<string, string | number | boolean | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => { if (v !== undefined && v !== "") qs.append(k, String(v)); });
    return request<Record<string, { net: number; trades: number; win_rate: number }>>(`/api/analytics/calendar?${qs}`);
  },
  breakdown: (dimension: string, filters: Record<string, string | number | boolean | undefined> = {}) => {
    const qs = new URLSearchParams({ dimension });
    Object.entries(filters).forEach(([k, v]) => { if (v !== undefined && v !== "") qs.append(k, String(v)); });
    return request<Array<{ key: string; trades: number; win_rate: number; net_pnl: string; avg_pnl: number; profit_factor: number | null; expectancy_r: number | null }>>(`/api/analytics/breakdown?${qs}`);
  },
  dimensions: () => request<string[]>("/api/analytics/dimensions"),

  // Missed setups
  createMissedTrade: (payload: MissedTradePayload) =>
    request<TradeDetail>("/api/trades/missed", { method: "POST", body: JSON.stringify(payload) }),

  // Phase 7: replay, MAE/MFE, bars, reports, AI review, charges
  replay: (tradeId: number) => request<ReplayData>(`/api/trades/${tradeId}/replay`),
  fetchTradeBars: (tradeId: number, force = false) =>
    request<{ status: string; symbol: string; timeframe: string; added: number }>(
      `/api/trades/${tradeId}/fetch-bars${force ? "?force=true" : ""}`, { method: "POST" }),
  marketDataBackfill: () =>
    request<{ trades: number; fetched: number; cached: number; failed: number; errors: string[] }>(
      "/api/market-data/backfill", { method: "POST" }),
  maeMfe: (filters: Record<string, string | number | boolean | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => { if (v !== undefined && v !== "") qs.append(k, String(v)); });
    return request<any>(`/api/review/mae-mfe?${qs}`);
  },
  barCoverage: () =>
    request<Array<{ instrument_id: number; symbol: string; timeframe: string; bars: number; first: string | null; last: string | null }>>("/api/bars/coverage"),
  deleteBars: (instrumentId: number, timeframe: string) =>
    request<{ deleted: number }>(`/api/bars?instrument_id=${instrumentId}&timeframe=${timeframe}`, { method: "DELETE" }),
  importBars: async (file: File, config: Record<string, unknown>) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("config", JSON.stringify(config));
    const res = await fetch("/api/bars/import", { method: "POST", body: fd });
    if (!res.ok) {
      let detail = "bar import failed";
      try { detail = (await res.json()).detail ?? detail; } catch { /* */ }
      throw new Error(detail);
    }
    return res.json() as Promise<{
      rows_read: number; imported: number; skipped: number; failed: number; errors: string[];
      timeframe: string; symbol: string; first: string | null; last: string | null; shared_with: string[];
    }>;
  },
  report: (params: Record<string, string | number | boolean | undefined>) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== "") qs.append(k, String(v)); });
    return request<any>(`/api/reports?${qs}`);
  },
  aiModels: (provider: string) => request<string[]>(`/api/settings/ai-models?provider=${encodeURIComponent(provider)}`),
  aiReview: (body: { period: string; anchor: string; account_id?: number; currency?: string; style?: string; include_demo?: boolean }) =>
    request<{ model: string; review: string; truncated: boolean; input_tokens: number; output_tokens: number }>(
      "/api/reports/ai-review", { method: "POST", body: JSON.stringify({ ...body, segment: SEGMENT }) }),
  estimateCharges: (body: { instrument_id: number; direction: string; entries: { price: string; quantity: string }[]; exits: { price: string; quantity: string }[] }) =>
    request<Record<string, string | boolean>>("/api/charges/estimate", { method: "POST", body: JSON.stringify(body) }),
  getMistakeRules: () => request<{ rules: Record<string, any>; explanations: Record<string, string> }>("/api/mistakes/rules"),
  mistakeDrilldown: (type: string, filters: Record<string, string | number | undefined> = {}) => {
    const qs = new URLSearchParams({ type });
    Object.entries(filters).forEach(([k, v]) => { if (v !== undefined && v !== "") qs.append(k, String(v)); });
    return request<TradeSummary[]>(`/api/mistakes/drilldown?${qs}`);
  },

  // Trades
  listTrades: (filters: TradeFilters = {}) => {
    const qs = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") qs.append(k, String(v));
    });
    const q = qs.toString();
    return request<TradeSummary[]>(`/api/trades${q ? `?${q}` : ""}`);
  },
  getTrade: (id: number) => request<TradeDetail>(`/api/trades/${id}`),
  starredTrades: () => request<ReportCardTrade[]>("/api/trades/starred"),
  keyTags: () => request<KeyTagCount[]>("/api/trades/key-tags"),
  markReviewed: (id: number) =>
    request<{ id: number; last_reviewed_at: string }>(`/api/trades/${id}/reviewed`, { method: "POST" }),
  saveDrawings: (id: number, drawings: TradeDetail["drawings"]) =>
    request<{ drawings: TradeDetail["drawings"] }>(`/api/trades/${id}/drawings`, { method: "PUT", body: JSON.stringify({ drawings }) }),
  createManualTrade: (payload: ManualTradePayload) =>
    request<TradeDetail>("/api/trades/manual", { method: "POST", body: JSON.stringify(payload) }),
  updateTrade: (id: number, patch: Partial<ManualTradePayload> & { pnl_only?: boolean; outcome?: string | null; starred?: boolean }) =>
    request<TradeDetail>(`/api/trades/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  deleteTrade: (id: number) => request<void>(`/api/trades/${id}`, { method: "DELETE" }),

  // Executions
  updateExecution: (id: number, patch: Partial<ExecutionRow>) =>
    request<ExecutionRow>(`/api/executions/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  deleteExecution: (id: number) => request<void>(`/api/executions/${id}`, { method: "DELETE" }),

  // Import
  previewImport: async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/import/preview", { method: "POST", body: fd });
    if (!res.ok) throw new Error(`${res.status}: preview failed`);
    return res.json() as Promise<{ headers: string[]; rows: Record<string, string>[]; delimiter: string }>;
  },
  runImport: async (file: File, config: Record<string, unknown>) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("config", JSON.stringify(config));
    const res = await fetch("/api/import/run", { method: "POST", body: fd });
    if (!res.ok) {
      let detail = "import failed";
      try { detail = (await res.json()).detail ?? detail; } catch { /* */ }
      throw new Error(`${res.status}: ${detail}`);
    }
    return res.json() as Promise<{ batch_id: number; rows_read: number; imported: number; skipped: number; failed: number; errors: string[] }>;
  },
  listBatches: () =>
    request<Array<{ id: number; source: string; filename: string | null; rows_read: number; rows_imported: number; rows_skipped: number; rows_failed: number; status: string; created_at: string; profile_name: string | null }>>("/api/import/batches"),
  undoBatch: (id: number) => request<{ status: string }>(`/api/import/batches/${id}`, { method: "DELETE" }),
  listProfiles: () =>
    request<Array<{ id: number; name: string; format: string; config: Record<string, unknown> }>>("/api/import/profiles"),
  saveProfile: (name: string, format: string, config: Record<string, unknown>) =>
    request<{ id: number }>("/api/import/profiles", { method: "POST", body: JSON.stringify({ name, format, config }) }),
  deleteProfile: (id: number) => request<void>(`/api/import/profiles/${id}`, { method: "DELETE" }),

  restoreBackup: async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/export/restore", { method: "POST", body: fd });
    if (!res.ok) throw new Error(`${res.status}: restore failed`);
    return res.json() as Promise<{ status: string; message?: string }>;
  },

  // Attachments
  uploadAttachment: async (tradeId: number, file: File | Blob, filename = "paste.png") => {
    const fd = new FormData();
    fd.append("file", file, filename);
    const res = await fetch(`/api/trades/${tradeId}/attachments`, { method: "POST", body: fd });
    if (!res.ok) throw new Error(`${res.status}: upload failed`);
    return res.json() as Promise<AttachmentRow>;
  },
  listJournalAttachments: (sessionId: number) => request<AttachmentRow[]>(`/api/journal/${sessionId}/attachments`),
  uploadJournalAttachment: async (sessionId: number, file: File | Blob, filename = "paste.png") => {
    const fd = new FormData();
    fd.append("file", file, filename);
    const res = await fetch(`/api/journal/${sessionId}/attachments`, { method: "POST", body: fd });
    if (!res.ok) throw new Error(`${res.status}: upload failed`);
    return res.json() as Promise<AttachmentRow>;
  },
  saveAnnotations: (attachmentId: number, shapes: Shape[]) =>
    request<AttachmentRow>(`/api/attachments/${attachmentId}/annotations`, { method: "PUT", body: JSON.stringify({ shapes }) }),

  // Notes
  listNotes: (params: { note_type?: string; q?: string; pinned?: boolean; in_review?: boolean } = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== "") qs.append(k, String(v)); });
    return request<Note[]>(`/api/notes?${qs}`);
  },
  createNote: (body: Partial<Note>) => request<Note>("/api/notes", { method: "POST", body: JSON.stringify(body) }),
  updateNote: (id: number, patch: Partial<Note>) =>
    request<Note>(`/api/notes/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  deleteNote: (id: number) => request<void>(`/api/notes/${id}`, { method: "DELETE" }),
  uploadNoteAttachment: async (noteId: number, file: File | Blob, filename = "paste.png") => {
    const fd = new FormData();
    fd.append("file", file, filename);
    const res = await fetch(`/api/notes/${noteId}/attachments`, { method: "POST", body: fd });
    if (!res.ok) throw new Error(`${res.status}: upload failed`);
    return res.json() as Promise<AttachmentRow>;
  },
  reviewDue: () => request<ReviewDue>("/api/notes/review/due"),
  reviewNote: (id: number, result: "got_it" | "again") =>
    request<Note>(`/api/notes/${id}/review`, { method: "POST", body: JSON.stringify({ result }) }),

  deleteAttachment: (id: number) =>
    request<void>(`/api/attachments/${id}`, { method: "DELETE" }),
};
