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
  title: "Crease Pulse — Live Cricket",
  description: "Every ball. Every innings. Live.",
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
      className={`${inter.variable} ${jetbrainsMono.variable} dark`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="relative font-sans antialiased selection:bg-[#ff3621] selection:text-white">
        <div aria-hidden="true" className="grid-backdrop" />
        <div aria-hidden="true" className="stadium-watermark" />
        {children}
      </body>
    </html>
  );
}
