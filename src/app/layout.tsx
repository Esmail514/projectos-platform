import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ProjectOS | Project workspace",
  description: "Manage project schemas, records, generated APIs, and platform activity in ProjectOS.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ar" dir="rtl" className="dark">
      <body className="bg-cyber-darker text-slate-100 min-h-screen antialiased selection:bg-cyber-accent selection:text-white">
        {children}
      </body>
    </html>
  );
}
