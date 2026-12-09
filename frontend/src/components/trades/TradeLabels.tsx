import { useCallback, useEffect, useRef, useState } from "react";
import { api, KeyTagCount, TakeAgain, TradeSummary } from "../../lib/api";

/** "Take this again?" answers, in the order they are shown. */
export const TAKE_AGAIN: { v: TakeAgain; label: string; tone: string }[] = [
  { v: "yes", label: "Yes", tone: "bg-pos/15 text-pos" },
  { v: "refine", label: "With refinements", tone: "bg-amber-400/15 text-amber-400" },
  { v: "no", label: "No", tone: "bg-neg/15 text-neg" },
];
const TONE: Record<string, string> = Object.fromEntries(TAKE_AGAIN.map((o) => [o.v, o.tone]));
const LABEL: Record<string, string> = Object.fromEntries(TAKE_AGAIN.map((o) => [o.v, o.label]));
export const KEY_TAG_MAX = 30;
export const NO_VALUE = "__none";

export function TakeAgainBadge({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="text-ink-faint">&mdash;</span>;
  return <span className={`badge whitespace-nowrap ${TONE[value] ?? ""}`}>{LABEL[value] ?? value}</span>;
}

export function KeyTagBadge({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="text-ink-faint">&mdash;</span>;
  return <span className="badge whitespace-nowrap bg-accent/15 text-accent-soft">#{value}</span>;
}

/** Yes / With refinements / No buttons; clicking the chosen one clears it. */
export function TakeAgainPicker({ value, onChange }: { value: TakeAgain | null; onChange: (v: TakeAgain | null) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {TAKE_AGAIN.map((o) => (
        <button key={o.v} type="button" onClick={() => onChange(value === o.v ? null : o.v)} aria-pressed={value === o.v}
          className={`badge cursor-pointer !px-2.5 !py-1 ${value === o.v ? o.tone : "bg-card-border text-ink-muted hover:text-ink"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Every Tag in use, most used first (for the filter and suggestions). */
export function useKeyTags() {
  const [tags, setTags] = useState<KeyTagCount[]>([]);
  const reload = useCallback(() => { api.keyTags().then(setTags).catch(() => undefined); }, []);
  useEffect(reload, [reload]);
  return { tags, reload };
}

/** Free-text tag box with the tags already in use as suggestions. */
export function KeyTagInput({ value, onChange, tags, className = "", ...rest }: {
  value: string; onChange: (v: string) => void; tags: KeyTagCount[]; className?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return (
    <>
      <input className={`input ${className}`} list="key-tag-options" maxLength={KEY_TAG_MAX} value={value}
        placeholder="e.g. CPI, NFP, Pullback" onChange={(e) => onChange(e.target.value)} {...rest} />
      <datalist id="key-tag-options">
        {tags.map((t) => <option key={t.tag} value={t.tag} />)}
      </datalist>
    </>
  );
}

/** Trade Log cell: pick the answer right in the table. */
export function TakeAgainCell({ trade, onSaved }: { trade: TradeSummary; onSaved: (v: TakeAgain | null) => void }) {
  const [busy, setBusy] = useState(false);
  async function change(v: string) {
    setBusy(true);
    try {
      const t = await api.updateTrade(trade.id, { take_again: (v || null) as TakeAgain | null });
      onSaved(t.take_again);
    } finally {
      setBusy(false);
    }
  }
  return (
    <span onClick={(e) => e.stopPropagation()} className="relative inline-flex" title="Would you take this trade again?">
      <TakeAgainBadge value={trade.take_again} />
      <select aria-label="Take this again?" disabled={busy} value={trade.take_again ?? ""} onChange={(e) => change(e.target.value)}
        className="absolute inset-0 opacity-0 cursor-pointer">
        <option value="">&mdash; (not set)</option>
        {TAKE_AGAIN.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
      </select>
    </span>
  );
}

/** Trade Log cell: click to type or change the Tag; Enter saves, Esc cancels. */
export function KeyTagCell({ trade, tags, onSaved }: {
  trade: TradeSummary; tags: KeyTagCount[]; onSaved: (v: string | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(trade.key_tag ?? "");
  const [err, setErr] = useState<string | null>(null);
  const saving = useRef(false);

  async function save() {
    if (saving.current) return;
    if (text.trim() === (trade.key_tag ?? "")) { setEditing(false); return; }
    saving.current = true;
    try {
      const t = await api.updateTrade(trade.id, { key_tag: text });
      onSaved(t.key_tag);
      setEditing(false);
      setErr(null);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      saving.current = false;
    }
  }

  if (!editing) {
    return (
      <button type="button" title="Click to set the tag" className="text-left"
        onClick={(e) => { e.stopPropagation(); setText(trade.key_tag ?? ""); setEditing(true); }}>
        {trade.key_tag ? <KeyTagBadge value={trade.key_tag} /> : <span className="text-ink-faint hover:text-ink-muted text-xs">+ tag</span>}
      </button>
    );
  }
  return (
    <span onClick={(e) => e.stopPropagation()} className="inline-block">
      <KeyTagInput autoFocus value={text} onChange={setText} tags={tags} className="!w-32 !py-0.5 text-xs"
        onBlur={save} onKeyDown={(e) => {
          if (e.key === "Enter") save();
          if (e.key === "Escape") { setEditing(false); setErr(null); }
        }} />
      {err && <span className="block text-neg text-[11px]">{err}</span>}
    </span>
  );
}

/** Trade page: Tag (saved on Enter / leaving the box) and Take this again? (saved on click). */
export function TradeLabelsEditor({ trade, onPatch }: {
  trade: TradeSummary; onPatch: (f: { take_again?: TakeAgain | null; key_tag?: string | null }) => Promise<void>;
}) {
  const { tags, reload } = useKeyTags();
  const [text, setText] = useState(trade.key_tag ?? "");
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setText(trade.key_tag ?? ""), [trade.key_tag]);

  async function run(f: { take_again?: TakeAgain | null; key_tag?: string | null }) {
    try {
      await onPatch(f);
      setErr(null);
      if ("key_tag" in f) reload();
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  const saveTag = () => { if (text.trim() !== (trade.key_tag ?? "")) run({ key_tag: text }); };

  return (
    <div className="space-y-3">
      <div>
        <label className="label">Tag &mdash; one word (CPI, NFP, Pullback, Retest&hellip;)</label>
        <KeyTagInput value={text} onChange={setText} tags={tags} onBlur={saveTag}
          onKeyDown={(e) => e.key === "Enter" && saveTag()} />
      </div>
      <div>
        <label className="label">Take this again?</label>
        <TakeAgainPicker value={trade.take_again} onChange={(v) => run({ take_again: v })} />
      </div>
      {err && <p className="text-neg text-xs">{err}</p>}
    </div>
  );
}
