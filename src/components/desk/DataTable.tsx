import { useState, type ReactNode } from "react";

/** One column of a laptop table. `sort` makes the header clickable; `align: "right"` for numbers. */
export interface Col<T> {
  key: string;
  label: ReactNode;
  render: (row: T) => ReactNode;
  sort?: (row: T) => number | string;
  align?: "right";
  width?: string;
  /** Hidden below this many pixels of table width, for less important columns. */
  className?: string;
}

/** The laptop's shared table: hairline rows, hover, optional sorting, a selected row and a row click.
 *  Used by the dashboard, and by Food, History and Supplements as they get laptop layouts. */
export default function DataTable<T>({ rows, cols, rowKey, onRow, selected, empty, initialSort, footer, rowClass, label }: {
  rows: T[];
  cols: Col<T>[];
  rowKey: (row: T) => string;
  onRow?: (row: T) => void;
  selected?: string | null;
  empty?: ReactNode;
  initialSort?: { key: string; dir: 1 | -1 };
  footer?: ReactNode;
  rowClass?: (row: T) => string | undefined;
  label: string;
}) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(initialSort ?? null);
  const col = sort ? cols.find((c) => c.key === sort.key && c.sort) : undefined;
  const shown = col && sort
    ? [...rows].sort((a, b) => { const x = col.sort!(a), y = col.sort!(b); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; })
    : rows;
  const toggle = (c: Col<T>) => {
    if (!c.sort) return;
    setSort((s) => (s && s.key === c.key ? { key: c.key, dir: s.dir === 1 ? -1 : 1 } : { key: c.key, dir: typeof c.sort!(rows[0] ?? ({} as T)) === "number" ? -1 : 1 }));
  };
  return (
    <table className="dt" aria-label={label}>
      <thead>
        <tr>
          {cols.map((c) => (
            <th key={c.key} scope="col" className={[c.align === "right" ? "r" : "", c.className ?? ""].join(" ").trim() || undefined} style={c.width ? { width: c.width } : undefined}
              aria-sort={sort?.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
              {c.sort ? (
                <button className="dt-sort" onClick={() => toggle(c)}>
                  {c.label}{sort?.key === c.key && <span aria-hidden="true">{sort.dir === 1 ? " ↑" : " ↓"}</span>}
                </button>
              ) : c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {shown.length === 0 && empty != null && (
          <tr><td colSpan={cols.length} className="dt-empty">{empty}</td></tr>
        )}
        {shown.map((r) => {
          const k = rowKey(r);
          return (
            <tr key={k} className={[onRow ? "click" : "", selected === k ? "sel" : "", rowClass?.(r) ?? ""].join(" ").trim() || undefined}
              onClick={onRow ? () => onRow(r) : undefined}
              onKeyDown={onRow ? (e) => { if (e.key === "Enter") onRow(r); } : undefined}
              tabIndex={onRow ? 0 : undefined} aria-selected={selected != null ? selected === k : undefined}>
              {cols.map((c) => <td key={c.key} className={[c.align === "right" ? "r num" : "", c.className ?? ""].join(" ").trim() || undefined}>{c.render(r)}</td>)}
            </tr>
          );
        })}
      </tbody>
      {footer && <tfoot>{footer}</tfoot>}
    </table>
  );
}
