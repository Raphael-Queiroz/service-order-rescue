import type { Metadata } from "next";
import { AppShell } from "./app-shell";
import "./globals.css";
import { SessionProvider } from "./session-context";

export const metadata: Metadata = {
  title: "Ipe Repair Workshop | Service desk",
  description: "A fictional hardware repair workshop and its service orders.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <SessionProvider>
          <AppShell>{children}</AppShell>
        </SessionProvider>
      </body>
    </html>
  );
}
