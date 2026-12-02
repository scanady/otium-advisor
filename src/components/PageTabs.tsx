import type { PageId } from "../pages/types";

interface Tab<T extends string> {
  id: T;
  label: string;
  count?: number;
  /** A word beside the label, e.g. "Draft". */
  note?: string;
  /** Where the tab goes when that isn't `#/<page>/<id>` (the landing tab of a page has no segment). */
  href?: string;
}

/** Sub-navigation for a page: one tab per question it answers, each with its own address (`#/money/assets`). */
export function PageTabs<T extends string>({ page, tabs, current, label }: { page: PageId; tabs: readonly Tab<T>[]; current: T; label: string }) {
  return (
    <nav className="page-tabs" aria-label={label}>
      {tabs.map((t) => (
        <a key={t.id} href={t.href ?? `#/${page}/${t.id}`} className="page-tab" aria-current={t.id === current ? "page" : undefined}>
          {t.label}
          {t.count !== undefined && (
            <span className="page-tab__count">
              <span className="sr-only">, </span>
              {t.count}
            </span>
          )}
          {t.note && <span className="page-tab__note">{t.note}</span>}
        </a>
      ))}
    </nav>
  );
}
