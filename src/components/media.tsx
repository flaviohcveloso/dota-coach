/* eslint-disable @next/next/no-img-element */
import clsx from "clsx";
import { heroImg, itemImg, prettyName, rankMedalIndex, rankName } from "@/lib/format";

export function HeroPortrait({ heroName, alt, className }: { heroName: string; alt?: string; className?: string }) {
  return (
    <img
      src={heroImg(heroName)}
      alt={alt ?? prettyName(heroName)}
      loading="lazy"
      className={clsx("rounded-md bg-surface-2 object-cover", className ?? "h-9 w-16")}
    />
  );
}

export function ItemIcon({ item, label, className }: { item: string; label?: string; className?: string }) {
  return (
    <img
      src={itemImg(item)}
      alt={label ?? prettyName(item)}
      title={label ?? prettyName(item)}
      loading="lazy"
      className={clsx("rounded bg-surface-2 object-cover", className ?? "h-7 w-10")}
    />
  );
}

export function RankBadge({ rankTier, size = "md" }: { rankTier: number | null | undefined; size?: "sm" | "md" | "lg" }) {
  const medal = rankMedalIndex(rankTier);
  const stars = rankTier ? rankTier % 10 : 0;
  const px = size === "lg" ? 64 : size === "md" ? 40 : 26;
  return (
    <span className="inline-flex items-center gap-2" title={rankName(rankTier)}>
      <span className="relative inline-block" style={{ width: px, height: px }}>
        <img src={`https://www.opendota.com/assets/images/dota2/rank_icons/rank_icon_${medal}.png`} alt={rankName(rankTier)} className="absolute inset-0 h-full w-full" />
        {stars > 0 && medal < 8 && (
          <img src={`https://www.opendota.com/assets/images/dota2/rank_icons/rank_star_${stars}.png`} alt="" className="absolute inset-0 h-full w-full" />
        )}
      </span>
      {size !== "sm" && <span className="text-sm text-muted">{rankName(rankTier)}</span>}
    </span>
  );
}
