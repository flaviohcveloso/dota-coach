"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function ReanalyzeButton({ matchId, playerSlot }: { matchId: number; playerSlot: number }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          const r = await fetch("/api/analyze", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ matchId, playerSlot, force: true }) });
          setBusy(false);
          if (r.ok) router.refresh();
          else setErr((await r.json()).error ?? "Failed");
        }}
        className="rounded-lg border border-line px-3 py-1.5 text-xs text-muted hover:text-ink disabled:opacity-50"
      >
        {busy ? "Re-analysing…" : "Re-analyse"}
      </button>
      {err && <span className="text-xs text-bad">{err}</span>}
    </div>
  );
}
