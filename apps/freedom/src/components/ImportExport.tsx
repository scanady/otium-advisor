import { ClipboardPaste, Download, FileSpreadsheet, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { accountLabel } from "@kumiren/engine/accounts";
import { money } from "@kumiren/engine/format";
import { ACCOUNT_KINDS, ASSET_KINDS, assetLabel, incomeLabel, type Plan } from "@kumiren/engine/plan";
import type { UpdatePlan } from "../pages/types";
import { applyImport, exportRows, readImport, toCsv, type ImportPreview } from "../transfer";
import { Segmented } from "@kumiren/ui/fields";
import { useToday } from "./today";
import "./ImportExport.css";

/**
 * Accounts, income, your home and other assets in and out of a spreadsheet: download (already
 * filled with what's here, or starter rows), fill in, upload or paste back, check the preview, apply.
 * Files are written and read on this computer only.
 */
export function ImportExport({ plan, update }: { plan: Plan; update: UpdatePlan }) {
  const today = useToday();
  const [open, setOpen] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [mode, setMode] = useState<"replace" | "add">("replace");
  const [done, setDone] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  // A skipped row leaves out the account or asset it stood for, and replacing would delete that.
  const blocked = mode === "replace" && (preview?.problems.length ?? 0) > 0;

  const download = () => {
    const blob = new Blob(["\uFEFF", toCsv(exportRows(plan))], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "kumiren-accounts-and-income.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const read = (text: string) => {
    setDone(null);
    setPreview(readImport(text, plan, today));
  };

  const apply = () => {
    if (!preview || blocked) return;
    update((p) => applyImport(p, preview, mode));
    setDone(`Brought in ${summary(preview)}.`);
    setPreview(null);
    setPasted("");
    setPasting(false);
  };

  return (
    <section className={`ie${open ? " is-open" : ""}`} aria-label="Spreadsheet import and export">
      <button type="button" className="ie__toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="ie__icon" aria-hidden>
          <FileSpreadsheet size={18} strokeWidth={1.9} />
        </span>
        <span className="ie__title">
          <b>Use a spreadsheet instead</b>
          <small>Download your accounts, income and home, fill them in at your own pace, and bring them back.</small>
        </span>
      </button>

      {open && (
        <div className="ie__body">
          <ol className="ie__steps">
            <li>
              <button type="button" className="btn btn--line btn--sm" onClick={download}>
                <Download size={15} strokeWidth={2} aria-hidden /> Download spreadsheet
              </button>
              <small>{plan.savings.accounts.length || plan.income.length ? "Filled with what's here now." : "With starter rows for each of you."} Opens in Numbers, Excel or LibreOffice.</small>
            </li>
            <li>
              <span className="ie__fill">
                Fill in a row per account, Social Security and other income; leave names blank to have them filled in. Copying from a statement? Put <b>Statement</b> under Source and the statement's date under As of, and the figure counts as checked.
              </span>
            </li>
            <li className="ie__in">
              <button type="button" className="btn btn--sm" onClick={() => file.current?.click()}>
                <Upload size={15} strokeWidth={2} aria-hidden /> Upload it
              </button>
              <input
                ref={file}
                type="file"
                accept=".csv,.tsv,.txt,text/csv"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) read(await f.text());
                  e.target.value = "";
                }}
              />
              <button type="button" className="btn btn--line btn--sm" onClick={() => setPasting((v) => !v)} aria-expanded={pasting}>
                <ClipboardPaste size={15} strokeWidth={2} aria-hidden /> Or paste rows
              </button>
            </li>
          </ol>

          {pasting && (
            <div className="ie__paste">
              <textarea
                rows={5}
                aria-label="Rows pasted from a spreadsheet"
                placeholder="Copy the rows, header included, from your spreadsheet and paste them here."
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
              />
              <button type="button" className="btn btn--sm" disabled={!pasted.trim()} onClick={() => read(pasted)}>
                Read these rows
              </button>
            </div>
          )}

          {preview && (
            <div className="ie__preview" aria-live="polite">
              <p className="ie__found">
                {preview.read ? (
                  <>
                    Found <b>{summary(preview)}</b>.
                  </>
                ) : (
                  "Nothing could be read from that."
                )}
              </p>
              {preview.read > 0 && (
                <ul className="ie__rows">
                  {preview.accounts.map((a) => (
                    <li key={a.id}>
                      <span>{accountLabel(a, plan.people, preview.accounts)}</span>
                      <span className="muted">{ACCOUNT_KINDS[a.kind].label}</span>
                      <b className="num">{money(a.balance)}</b>
                      <span className="muted num">{a.monthlyContribution + a.employerMatch ? `+${money(a.monthlyContribution + a.employerMatch)}/mo` : ""}</span>
                    </li>
                  ))}
                  {[...preview.socialSecurity, ...preview.income].map((i) => (
                    <li key={i.id}>
                      <span>{incomeLabel(i, plan.people)}</span>
                      <span className="muted">{i.kind === "social-security" ? `claims at ${i.claimAge}` : i.payout === "once" ? "lump sum" : "income"}</span>
                      <b className="num">{i.kind === "other" && i.payout === "once" ? money(i.amount) : `${money(i.amount / 12)} a month`}</b>
                      <span />
                    </li>
                  ))}
                  {preview.assets.map((a) => (
                    <li key={a.id}>
                      <span>{assetLabel(a, plan)}</span>
                      <span className="muted">{ASSET_KINDS[a.kind].label}</span>
                      <b className="num">{money(a.value)}</b>
                      <span className="muted num">{a.loan ? `owes ${money(a.loan.balance)}` : ""}</span>
                    </li>
                  ))}
                </ul>
              )}
              {preview.problems.length > 0 && (
                <div className="ie__problems" role="alert">
                  <b>
                    {preview.problems.length} {preview.problems.length === 1 ? "row was" : "rows were"} skipped
                  </b>
                  <ul>
                    {preview.problems.map((p) => (
                      <li key={p.row}>
                        Row {p.row}: {p.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {preview.read > 0 && (
                <div className="ie__apply">
                  <Segmented
                    label="Replace or add"
                    value={mode}
                    options={[
                      { value: "replace", label: "Replace what's here" },
                      { value: "add", label: "Add to it" },
                    ]}
                    onChange={setMode}
                  />
                  <button type="button" className="btn" onClick={apply} disabled={blocked}>
                    Bring these in
                  </button>
                  <button type="button" className="link" onClick={() => setPreview(null)}>
                    Cancel
                  </button>
                  <small className="ie__note">
                    {blocked
                      ? "Replacing would delete anything a skipped row stood for. Fix those rows and read the file again, or choose Add to it."
                      : mode === "replace"
                        ? "Accounts and other income in the file take the place of what's here. Homes and other assets here that aren't in the file are removed, along with their goals. Sections the file leaves out stay as they are."
                        : "Accounts and income in the file are added. Social Security replaces that person's entry."}
                  </small>
                </div>
              )}
            </div>
          )}

          {done && (
            <p className="ie__done" role="status">
              {done}
            </p>
          )}

          <p className="note">
            The file is saved to and read from this computer; nothing is uploaded anywhere. To keep it private, fill it in with a spreadsheet app on this computer rather than
            an online one.
          </p>
        </div>
      )}
    </section>
  );
}

function summary(p: ImportPreview): string {
  const parts: string[] = [];
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  if (p.accounts.length) parts.push(n(p.accounts.length, "account", "accounts"));
  if (p.socialSecurity.length) parts.push(n(p.socialSecurity.length, "Social Security entry", "Social Security entries"));
  if (p.income.length) parts.push(n(p.income.length, "other income", "other incomes"));
  if (p.assets.length) parts.push(n(p.assets.length, "home or other asset", "homes and other assets"));
  return parts.join(", ") || "nothing";
}
