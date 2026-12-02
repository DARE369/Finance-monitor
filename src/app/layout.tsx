import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Finance Monitor",
  description: "Private personal finance control centre",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

const links = [
  { href: "/", label: "Overview" },
  { href: "/transactions", label: "Transactions" },
  { href: "/accounts", label: "Accounts" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-NG">
      <body className="min-h-screen antialiased">
        <header className="border-b" style={{ borderColor: "var(--line)", background: "var(--card)" }}>
          <nav className="mx-auto flex max-w-4xl items-center gap-5 px-4 py-3 text-sm">
            <span className="font-semibold">Finance Monitor</span>
            {links.map((l) => (
              <Link key={l.href} href={l.href} className="hover:underline" style={{ color: "var(--muted)" }}>
                {l.label}
              </Link>
            ))}
          </nav>
        </header>
        <main className="mx-auto max-w-4xl px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
