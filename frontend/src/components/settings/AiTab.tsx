import { useEffect, useState } from "react";
import { api } from "../../lib/api";

type Provider = "gemini" | "groq" | "anthropic";

interface AiCfg {
  enabled: boolean;
  provider?: Provider;
  api_key: string; api_key_set?: boolean; model: string; // Claude
  gemini_api_key?: string; gemini_api_key_set?: boolean; gemini_model?: string;
  groq_api_key?: string; groq_api_key_set?: boolean; groq_model?: string;
}

const PROVIDERS: { id: Provider; name: string; tag: string; blurb: string }[] = [
  { id: "gemini", name: "Google Gemini", tag: "Free",
    blurb: "Free tier, no card needed. Good quality. Google may use what you send on the free tier to improve its products." },
  { id: "groq", name: "Groq", tag: "Free",
    blurb: "Free tier, no card needed. Open models (e.g. gpt-oss-120b), very fast. Small per-minute limit, so reviews are kept short." },
  { id: "anthropic", name: "Claude (Anthropic)", tag: "Paid",
    blurb: "Best-written reviews. Each review is billed to your Anthropic API key." },
];

const FIELDS: Record<Provider, { key: keyof AiCfg; set: keyof AiCfg; model: keyof AiCfg; label: string; placeholder: string; link?: string }> = {
  gemini: { key: "gemini_api_key", set: "gemini_api_key_set", model: "gemini_model", label: "Gemini API key", placeholder: "AIza…",
    link: "https://aistudio.google.com/apikey" },
  groq: { key: "groq_api_key", set: "groq_api_key_set", model: "groq_model", label: "Groq API key", placeholder: "gsk_…",
    link: "https://console.groq.com/keys" },
  anthropic: { key: "api_key", set: "api_key_set", model: "model", label: "Anthropic API key", placeholder: "sk-ant-…" },
};

export default function AiTab() {
  const [cfg, setCfg] = useState<AiCfg | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [models, setModels] = useState<Partial<Record<Provider, string[]>>>({});
  const [loadingModels, setLoadingModels] = useState(false);

  useEffect(() => {
    api.getSettings().then((s) => setCfg((s.ai_review as AiCfg) ?? { enabled: false, provider: "gemini", api_key: "", model: "claude-opus-5-5" }));
  }, []);

  if (!cfg) return <p className="text-ink-muted text-sm">Loading&hellip;</p>;
  // Settings saved before providers existed: Claude if a Claude key is saved, else Gemini.
  const provider: Provider = cfg.provider ?? (cfg.api_key_set ? "anthropic" : "gemini");
  const f = FIELDS[provider];
  const update = (patch: Partial<AiCfg>) => { setCfg({ ...cfg, ...patch }); setMsg(null); };

  async function save(): Promise<boolean> {
    try {
      const saved = await api.updateSettings({ ai_review: { ...cfg, provider } });
      setCfg(saved.ai_review as AiCfg);
      setErr(null);
      setMsg("Saved.");
      return true;
    } catch (e) {
      setErr((e as Error).message);
      return false;
    }
  }

  async function loadModels() {
    setLoadingModels(true);
    setErr(null);
    try {
      if (!(await save())) return;
      const list = await api.aiModels(provider);
      setModels((m) => ({ ...m, [provider]: list }));
      setMsg(list.length ? `Key works. ${list.length} models available.` : "Key works, but no chat models were listed.");
    } catch (e) {
      setMsg(null);
      setErr((e as Error).message.replace(/^\d+:\s*/, ""));
    } finally {
      setLoadingModels(false);
    }
  }

  const list = models[provider];
  const modelValue = (cfg[f.model] as string | undefined) ?? "";

  return (
    <div className="max-w-xl space-y-4">
      <div className="card p-4 text-sm text-ink-muted space-y-2">
        <p><span className="text-ink font-medium">Optional and off by default.</span> When enabled, the Reports page can ask an AI to write a weekly or monthly review.</p>
        <p>It sends an anonymized statistics summary &mdash; KPIs, setup and mistake totals, discipline counts &mdash; with no account names, trade notes or lessons.</p>
      </div>
      <div className="card p-4 space-y-4">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={cfg.enabled} onChange={(e) => update({ enabled: e.target.checked })} />
          Enable AI weekly review
        </label>

        <div>
          <label className="label">Provider</label>
          <div className="grid gap-2">
            {PROVIDERS.map((p) => (
              <label key={p.id} className={`flex gap-3 items-start p-2.5 rounded-lg border cursor-pointer ${provider === p.id ? "border-accent bg-accent/10" : "border-card-border hover:bg-card-hover"}`}>
                <input type="radio" name="ai-provider" className="mt-1" checked={provider === p.id} onChange={() => { update({ provider: p.id }); setErr(null); }} />
                <span>
                  <span className="text-sm text-ink font-medium">{p.name}</span>
                  <span className={`badge ml-2 ${p.tag === "Free" ? "bg-pos/15 text-pos" : "bg-card-border text-ink-muted"}`}>{p.tag}</span>
                  <span className="block text-xs text-ink-muted mt-0.5">{p.blurb}</span>
                </span>
              </label>
            ))}
          </div>
        </div>

        <div>
          <label className="label">{f.label}</label>
          <input className="input font-mono" type="password" autoComplete="off" value={(cfg[f.key] as string | undefined) ?? ""}
            placeholder={f.placeholder} onChange={(e) => update({ [f.key]: e.target.value } as Partial<AiCfg>)} />
          <p className="text-[11px] text-ink-faint mt-1">
            {f.link && <>Get a free key at <a className="text-accent-soft hover:underline" href={f.link} target="_blank" rel="noreferrer">{f.link.replace("https://", "")}</a>. </>}
            Stored only in your local database and never shown in full again.{cfg[f.set] ? " A key is saved." : ""}
          </p>
        </div>

        <div>
          <label className="label">Model</label>
          {provider === "anthropic" ? (
            <>
              <input className="input font-mono" value={modelValue} onChange={(e) => update({ model: e.target.value })} />
              <p className="text-[11px] text-ink-faint mt-1">Default <span className="font-mono">claude-opus-5-5</span>. Use <span className="font-mono">claude-sonnet-5-5</span> for a cheaper review.</p>
            </>
          ) : (
            <>
              <div className="flex gap-2">
                {list ? (
                  <select className="input font-mono" value={modelValue} onChange={(e) => update({ [f.model]: e.target.value } as Partial<AiCfg>)}>
                    <option value="">Automatic ({list[0] ?? "best available"})</option>
                    {modelValue && !list.includes(modelValue) && <option value={modelValue}>{modelValue}</option>}
                    {list.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                ) : (
                  <input className="input font-mono" value={modelValue} placeholder="Automatic (best free model)"
                    onChange={(e) => update({ [f.model]: e.target.value } as Partial<AiCfg>)} />
                )}
                <button className="btn-ghost whitespace-nowrap" onClick={loadModels} disabled={loadingModels}>
                  {loadingModels ? "Checking…" : "Test key & list models"}
                </button>
              </div>
              <p className="text-[11px] text-ink-faint mt-1">
                Leave on Automatic to use {provider === "gemini" ? "the newest stable Gemini Flash model" : "gpt-oss-120b (or the best available)"}.
              </p>
            </>
          )}
        </div>

        <div className="flex items-center gap-3">
          <button className="btn-primary" onClick={save}>Save</button>
          {msg && <span className="text-pos text-sm">{msg}</span>}
          {err && <span className="text-neg text-sm">{err}</span>}
        </div>
      </div>
    </div>
  );
}
