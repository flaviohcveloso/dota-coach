import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { MobileNav, Sidebar } from "@/components/sidebar";
import { currentProfile } from "@/lib/auth/current";
import "./globals.css";

export const metadata: Metadata = {
  title: "Dota Coach — AI match analysis & personal coaching",
  description: "Paste a Dota 2 match ID and get an evidence-based coaching review of your play.",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const profile = await currentProfile().catch(() => null);
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="min-h-screen">
        <div className="relative z-10 flex min-h-screen">
          <Sidebar profile={profile} />
          <main className="min-w-0 flex-1">
            <MobileNav />
            <div className="px-5 py-6 md:px-10 md:py-8">
              <div className="mx-auto max-w-6xl">{children}</div>
            </div>
          </main>
        </div>
      </body>
    </html>
  );
}
