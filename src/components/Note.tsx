import type { ReactNode } from "react";

/** A chart's explanation, shown in full under the chart. */
export default function Note({ children, style }: { children: ReactNode; style?: React.CSSProperties }) {
  return <p className="chart-note" style={style}>{children}</p>;
}
