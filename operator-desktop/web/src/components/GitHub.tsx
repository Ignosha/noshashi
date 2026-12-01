import { useCallback, useEffect, useState } from "react";
import { call, errorText } from "../bridge";
import { useStore } from "../store";

const sections = { pulls: "Open pull requests", runs: "Recent CI runs", issues: "Recent open issues", releases: "Latest releases" };
type Section = keyof typeof sections;
type Row = { id: string; title?: string; branch?: string; sha?: string; state?: string; number?: string };
type Page = { rows: Row[] } | { error: string };

export function GitHubSection({ onFix }: { onFix: (branch: string, sha: string) => void }) {
  const { native } = useStore();
  const [connected, setConnected] = useState(false);
  const [pages, setPages] = useState<Partial<Record<Section, Page>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async (configure: boolean) => {
    setBusy(true);
    setError("");
    setPages({});
    try {
      const config = await call<{ connected: boolean }>(configure ? "github-configure" : "github-config", {}, configure ? 600000 : 35000);
      setConnected(config.connected);
      if (config.connected) await Promise.all((Object.keys(sections) as Section[]).map(async section => {
        const page = await call<{ rows: Row[] }>("github-page", { section }).catch(e => ({ error: errorText(e) }));
        setPages(current => ({ ...current, [section]: page }));
      }));
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { if (native) void load(false); }, [native, load]);
  return <section aria-labelledby="github-heading">
    <div className="section-head"><h2 id="github-heading" className="section-title">GitHub</h2>
      <div className="toolbar">{connected && <button className="button" disabled={busy} onClick={() => void load(false)}>Refresh</button>}
      <button className="button" disabled={!native || busy} onClick={() => void load(true)}>{connected ? "Manage connection" : "Connect GitHub"}</button></div>
    </div>
    <p className="section-note">Ignosha/noshashi</p>
    {error && <p role="alert">{error}</p>}
    {!connected ? <p className="empty">{busy ? "Checking connection…" : "GitHub disconnected"}</p> :
      (Object.entries(sections) as [Section, string][]).map(([key, label]) => {
        const page = pages[key];
        return <article className="card" key={key}><h3>{label}</h3>
          {!page ? <p>Loading…</p> : "error" in page ? <p role="alert">{page.error}</p> :
            page.rows.length === 0 ? <p>No entries in the latest response.</p> :
            <ul>{page.rows.map(row => <li key={row.id}>{row.number && <strong>#{row.number} </strong>}{row.title} {row.branch && <code>{row.branch}</code>} {row.state}
              {key === "runs" && row.state === "failure" && row.branch && row.sha && <button className="button" onClick={() => onFix(row.branch!, row.sha!)}>Fix with Coder</button>}
            </li>)}</ul>}
        </article>;
      })}
  </section>;
}
