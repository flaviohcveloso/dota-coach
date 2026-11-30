"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import type { Profile } from "@/lib/types";
import { rankName } from "@/lib/format";

const NAV = [
  { href: "/", label: "Overview", icon: "M3 12l9-8 9 8M5 10v10h14V10" },
  { href: "/analyze", label: "Analyze Match", icon: "M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5" },
  { href: "/matches", label: "Match History", icon: "M4 6h16M4 12h16M4 18h10" },
  { href: "/progress", label: "My Progress", icon: "M4 19l5-6 4 3 7-9" },
  { href: "/heroes", label: "Heroes", icon: "M12 3l8 4v6c0 4-3.5 7-8 8-4.5-1-8-4-8-8V7z" },
  { href: "/coach", label: "AI Coach", icon: "M4 5h16v11H8l-4 4z" },
  { href: "/settings", label: "Settings", icon: "M12 9a3 3 0 100 6 3 3 0 000-6zM4 12h2m12 0h2M12 4v2m0 12v2" },
];

export function Sidebar({ profile }: { profile: Profile | null }) {
  const path = usePathname();
  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line bg-surface/70 backdrop-blur md:flex">
      <Link href="/" className="flex items-center gap-2.5 px-5 pb-6 pt-6">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-accent to-accent-2 text-sm font-black text-black">DC</span>
        <span className="text-[15px] font-semibold tracking-tight">
          Dota <span className="text-gradient">Coach</span>
        </span>
      </Link>
      <nav className="flex flex-col gap-0.5 px-3">
        {NAV.map((n) => {
          const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
          return (
            <Link
              key={n.href}
              href={n.href}
              className={clsx(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition",
                active ? "bg-white/[0.06] text-ink" : "text-muted hover:bg-white/[0.03] hover:text-ink",
              )}
            >
              <svg viewBox="0 0 24 24" className={clsx("h-4 w-4", active ? "text-accent" : "")} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                <path d={n.icon} />
              </svg>
              {n.label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto border-t border-line p-4">
        {profile?.accountId ? (
          <Link href="/settings" className="flex items-center gap-3">
            {profile.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={profile.avatarUrl} alt="" className="h-9 w-9 rounded-full" />
            ) : (
              <span className="h-9 w-9 rounded-full bg-surface-2" />
            )}
            <span className="min-w-0">
              <span className="block truncate text-sm">{profile.personaName ?? `Account ${profile.accountId}`}</span>
              <span className="block text-xs text-muted">
                {rankName(profile.rankTier)} {profile.steamVerified ? "· Steam" : ""}
              </span>
            </span>
          </Link>
        ) : (
          <Link href="/settings" className="block rounded-lg border border-line px-3 py-2 text-center text-xs text-muted hover:text-ink">
            Sign in with Steam
          </Link>
        )}
      </div>
    </aside>
  );
}

export function MobileNav() {
  const path = usePathname();
  return (
    <nav className="sticky top-0 z-20 flex gap-1 overflow-x-auto border-b border-line bg-surface/90 px-3 py-2 backdrop-blur md:hidden">
      {NAV.map((n) => {
        const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
        return (
          <Link key={n.href} href={n.href} className={clsx("whitespace-nowrap rounded-md px-3 py-1.5 text-xs", active ? "bg-white/[0.08] text-ink" : "text-muted")}>
            {n.label}
          </Link>
        );
      })}
    </nav>
  );
}
