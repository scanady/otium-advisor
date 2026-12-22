import { Bot, Copy } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { getAssistant, setAssistant } from "../assistant/client";
import type { AssistantState } from "../assistant/types";
import { whenWritten } from "@kumiren/engine/format";
import { Switch } from "@kumiren/ui/Switch";
import "./AssistantAccess.css";

/** How many calls the panel lists; the log file keeps them all. */
const SHOWN = 6;

/** What to paste into Claude Desktop's config: it speaks MCP over stdio, so a small bridge in the Kumiren folder carries each call here. */
const claudeConfig = (s: AssistantState) =>
  JSON.stringify({ mcpServers: { kumiren: { command: "node", args: [`${s.folder}/scripts/mcp-bridge.mjs`, s.url, s.token] } } }, null, 2);

/** The switch for letting an assistant read the plan and suggest changes: off until turned on, with what it did listed here. */
export function AssistantAccess({ today }: { today: Date }) {
  const id = useId();
  const [state, setState] = useState<AssistantState | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let current = true;
    getAssistant().then(
      (s) => current && setState(s),
      (err: Error) => current && setProblem(err.message),
    );
    return () => {
      current = false;
    };
  }, []);

  const change = async (patch: Parameters<typeof setAssistant>[0]) => {
    setProblem(null);
    try {
      setState(await setAssistant(patch));
    } catch (err) {
      setProblem((err as Error).message);
    }
  };

  const copy = async (s: AssistantState) => {
    await navigator.clipboard.writeText(claudeConfig(s));
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <section className="aa" aria-labelledby={`${id}-h`}>
      <b id={`${id}-h`}>
        <Bot size={13} strokeWidth={2.2} aria-hidden /> Assistant access
      </b>
      <p className="aa__note">
        Kumiren makes no AI calls. Turn this on and an assistant you run, like Claude Desktop, can read your plan, try changes and suggest them. What it reads goes wherever that assistant runs. It can't change your plan: each suggestion waits on Decide until both of you agree.
      </p>
      <label className="aa__row">
        <span>Let an assistant read my plan</span>
        <Switch checked={!!state?.enabled} onChange={(enabled) => change({ enabled })} label="Let an assistant read my plan" />
      </label>
      {state?.enabled && (
        <>
          <label className="aa__row">
            <span>Leave out names and what you wrote</span>
            <Switch checked={state.redact} onChange={(redact) => change({ redact })} label="Leave out names and what you wrote" />
          </label>
          <p className="aa__sub">Connect Claude Desktop</p>
          <p className="aa__note">Add this to Claude Desktop's settings under Developer, Edit config, then restart it. It needs Node on this computer.</p>
          <pre className="aa__config" tabIndex={0}>
            {claudeConfig(state)}
          </pre>
          <div className="aa__actions">
            <button type="button" className="btn btn--line btn--sm" onClick={() => copy(state)}>
              <Copy size={14} strokeWidth={2.2} aria-hidden /> {copied ? "Copied" : "Copy the config"}
            </button>
            <button type="button" className="btn btn--quiet btn--sm" onClick={() => change({ newToken: true })}>
              Make a new token
            </button>
          </div>
          <p className="aa__note">A new token stops every connection made with the old one. Other assistants connect to {state.url} with the token as a bearer token.</p>
          <p className="aa__sub">What it has done</p>
          {state.activity.length === 0 ? (
            <p className="aa__note">Nothing yet.</p>
          ) : (
            <ul className="aa__log">
              {state.activity.slice(0, SHOWN).map((a) => (
                <li key={a.at + a.tool}>
                  <span>{whenWritten(new Date(a.at).getTime(), today)}</span> {a.summary}
                </li>
              ))}
            </ul>
          )}
          <p className="aa__note">Every call is kept in data/assistant-log.jsonl.</p>
        </>
      )}
      {problem && (
        <p className="aa__note aa__note--problem" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}
