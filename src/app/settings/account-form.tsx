"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function AccountForm({ current }: { current: number | null }) {
  const [value, setValue] = useState(current ? String(current) : "");
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  return (
    <form
      className="mt-5 border-t border-line pt-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setMsg(null);
        const accountId = value.trim() ? Number(value.trim()) : null;
        const r = await fetch("/api/profile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accountId }) });
        if (r.ok) {
          setMsg("Saved.");
          router.refresh();
        } else setMsg((await r.json()).error ?? "Failed");
      }}
    >
      <label className="text-xs text-muted">Or enter your Dota 2 friend ID / account ID manually (not verified)</label>
      <div className="mt-2 flex gap-2">
        <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="e.g. 123456789" className="flex-1 rounded-lg bg-black/30 px-3 py-2 text-sm outline-none ring-1 ring-line focus:ring-accent/60" />
        <button className="rounded-lg border border-line px-4 text-sm hover:bg-white/[0.04]">Save</button>
      </div>
      {msg && <p className="mt-2 text-xs text-muted">{msg}</p>}
    </form>
  );
}
