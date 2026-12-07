import type { ReactNode } from "react";
import "./legacy-globals.css";

/* The Before prototype keeps the styles of the original service desk. */
export default function BeforeLayout({ children }: { children: ReactNode }) {
  return <div data-before-shell="">{children}</div>;
}
