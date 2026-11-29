import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Arabic, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const ibmPlexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-arabic",
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-mono",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: "#020617",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  title: "ProjectOS - Multi-Project, Auto-API & 360° Observability Console",
  description:
    "Enterprise cloud console for multi-project management, auto-generated REST APIs, direct SQL execution, and 360-degree Linux server observability.",
  keywords: [
    "ProjectOS",
    "Backend as a Service",
    "Auto API",
    "Observability",
    "PostgreSQL",
    "Prisma",
    "Cloud Console",
  ],
  authors: [{ name: "ProjectOS Platform Team" }],
  icons: {
    icon: "/favicon.ico",
  },
  openGraph: {
    title: "ProjectOS - Multi-Project & Observability Cloud Console",
    description: "Precision cloud platform featuring auto-generated REST APIs, schema designer, and 360° server observability.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ar"
      dir="rtl"
      className={`dark ${ibmPlexArabic.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body
        suppressHydrationWarning
        className="font-sans bg-[#020617] text-slate-100 min-h-screen antialiased selection:bg-cyan-500/25 selection:text-white"
      >
        {children}
      </body>
    </html>
  );
}
