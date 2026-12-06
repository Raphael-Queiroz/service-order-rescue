import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ipe Repair Workshop | Service desk",
  description: "A fictional hardware repair workshop and its service orders.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <header><div className="top">
          <Link className="brand" href="/" aria-label="Ipe Repair Workshop, home">
            <svg aria-hidden="true" viewBox="0 0 40 40"><path d="M1 28 13 4h7L8 28zm10 5L25 5h7L18 33zm10 3 13-26h6L28 36z" /></svg>
            Ipe Repair Workshop
          </Link>
          <nav aria-label="Service desk"><Link href="/">Orders</Link><Link href="/orders/new">New order</Link></nav>
        </div></header>
        <main id="main">{children}</main>
        <footer><span>Ipe Repair Workshop</span><span>Local demo · Fictional records</span></footer>
      </body>
    </html>
  );
}
