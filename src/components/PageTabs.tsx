import type { PageId } from "../pages/types";

/** Sub-navigation for a page: one tab per question it answers, each with its own address (`#/money/assets`). */
export function PageTabs<T extends string>({ page, tabs, current, label }: { page: PageId; tabs: readonly { id: T; label: string; count?: number }[]; current: T; label: string }) {
  return (
    <nav className="page-tabs" aria-label={label}>
      {tabs.map((t) => (
        <a key={t.id} href={`#/${page}/${t.id}`} className="page-tab" aria-current={t.id === current ? "page" : undefined}>
          {t.label}
          {t.count !== undefined && <span className="page-tab__count">{t.count}</span>}
        </a>
      ))}
    </nav>
  );
}
