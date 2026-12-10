import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

const plexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-sans",
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-plex-mono",
});

export const metadata: Metadata = {
  title: "kleitik — Unduh video & foto TikTok dan Instagram",
  description:
    "Unduh video HD, foto, reels, dan story TikTok & Instagram tanpa watermark dengan cepat.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "kleitik",
  },
  icons: {
    icon: "/icon-192.png",
    apple: "/icon-192.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#160B10",
  width: "device-width",
  initialScale: 1,
};

const themeInitScript = `
  (function () {
    try {
      var saved = localStorage.getItem("kleitik_theme");
      if (saved === "light") {
        document.documentElement.classList.add("light");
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
      lang="id"
      suppressHydrationWarning
      className={`${plexSans.variable} ${plexMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="bg-surface text-on-surface font-sans antialiased selection:bg-primary selection:text-on-primary">
        {children}
      </body>
    </html>
  );
}
