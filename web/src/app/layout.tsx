import type { Metadata } from "next";
import { Bricolage_Grotesque, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { TelemetryProvider } from "@/components/TelemetryProvider";
import { LiveTelemetryBar } from "@/components/LiveTelemetryBar";
import { CommandPalette } from "@/components/CommandPalette";
import { PitchlineBackdrop } from "@/components/PitchlineBackdrop";
import { AskAiDrawer } from "@/components/AskAiDrawer";
import { CreaseBrandLoader } from "@/components/CreaseBrandLoader";

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-bricolage",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jakarta",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jetbrains-mono",
});

export const metadata: Metadata = {
  title: "Crease Analytics — Interactive Cricket Intelligence",
  description:
    "Interactive cricket analytics workspace with live score updates, animated run-rate charts, dynamic SVG wagon wheel, pitch maps, and AI scouting.",
};

const themeInitScript = `
(function() {
  try {
    var saved = localStorage.getItem('crease-theme');
    if (saved === 'light') {
      document.documentElement.classList.remove('dark');
    } else {
      document.documentElement.classList.add('dark');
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
      className={`${bricolage.variable} ${jakarta.variable} ${jetbrainsMono.variable} dark`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="cricket-motif-canvas relative font-sans antialiased selection:bg-[#0E7490]/20 selection:text-[#123E2A] dark:selection:bg-cyan-500/25 dark:selection:text-slate-200">
        <CreaseBrandLoader variant="splash" />
        <PitchlineBackdrop />
        <div className="relative z-10">
          <TelemetryProvider>
            <LiveTelemetryBar />
            {children}
            <CommandPalette />
            <AskAiDrawer />
          </TelemetryProvider>
        </div>
      </body>
    </html>
  );
}
