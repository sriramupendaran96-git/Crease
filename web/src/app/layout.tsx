import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
});

export const metadata: Metadata = {
  title: "Crease — Live Cricket Center",
  description:
    "Real-time cricket scores, recent results, and upcoming fixtures powered by Sportmonks, CricketData, Supabase, and Vercel.",
};

const themeInitScript = `
(function() {
  try {
    var saved = localStorage.getItem('crease-theme');
    if (saved === 'dark') {
      document.documentElement.classList.add('dark');
    } else if (saved === 'light') {
      document.documentElement.classList.remove('dark');
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="relative font-sans antialiased selection:bg-emerald-300/45 selection:text-emerald-950 dark:selection:bg-emerald-500/35 dark:selection:text-white">
        <div aria-hidden="true" className="ambient-orb ambient-orb-1" />
        <div aria-hidden="true" className="ambient-orb ambient-orb-2" />
        <div aria-hidden="true" className="ambient-orb ambient-orb-3" />
        {children}
      </body>
    </html>
  );
}
