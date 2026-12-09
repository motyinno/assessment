import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { SessionProvider } from "next-auth/react";
// Fonts are bundled from npm (@fontsource) instead of next/font/google: the
// Docker build must not depend on reaching Google Fonts, which failed the
// production build. Each subset carries a unicode-range, so browsers only
// download the files a page actually needs.
import "@fontsource-variable/inter/wght.css";
// Display face for the climb card headline. Latin only — Cyrillic falls back to Inter.
import "@fontsource/bricolage-grotesque/latin-600.css";
import "@fontsource/bricolage-grotesque/latin-800.css";
import "./globals.css";

const fontVars = {
  "--font-sans": "'Inter Variable', ui-sans-serif, system-ui, sans-serif",
  "--font-display": "'Bricolage Grotesque', 'Inter Variable', ui-sans-serif, system-ui, sans-serif",
} as CSSProperties;

export const metadata: Metadata = {
  title: "Node Assessment",
  description: "Node Assessment — assessments and development plans",
};

// Runs before paint so the page never flashes the wrong theme.
const themeBootstrap = `(() => {
  try {
    const saved = localStorage.getItem('theme');
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const dark = saved ? saved === 'dark' : systemDark;
    if (dark) document.documentElement.classList.add('dark');
  } catch (_) {}
})();`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="font-sans" style={fontVars} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body className="antialiased">
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
