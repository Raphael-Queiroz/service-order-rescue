import type { Metadata } from "next";
import localFont from "next/font/local";
import { AppShell } from "./app-shell";
import "./globals.css";
import { SessionProvider } from "./session-context";

/* Instrument Sans, SIL Open Font License 1.1 (see fonts/InstrumentSans-OFL.txt). */
const instrumentSans = localFont({
  src: "./fonts/InstrumentSans-Variable.ttf",
  weight: "400 700",
  display: "swap",
  variable: "--font-instrument",
});

export const metadata: Metadata = {
  title: "Ipe Repair Workshop | Service desk",
  description: "A fictional hardware repair workshop and its service orders.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={instrumentSans.variable}>
      <body>
        <SessionProvider>
          <AppShell>{children}</AppShell>
        </SessionProvider>
      </body>
    </html>
  );
}
