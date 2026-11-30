"use client";
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";

interface Msg {
  role: "user" | "assistant";
  content: string;
}

const SUGGESTIONS = [
  "Why did I lose this game?",
  "What was my biggest mistake?",
  "Was my item build correct?",
  "How could I have won my lane?",
  "Compare my last three games.",
  "Am I improving?",
];

export function CoachChat({ matches, llm }: { matches: Array<{ matchId: number; label: string }>; llm: boolean }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState<number | null>(matches[0]?.matchId ?? null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/chat")
      .then((r) => r.json())
      .then((h: Msg[]) => setMsgs(h.map((m) => ({ role: m.role, content: m.content }))))
      .catch(() => undefined);
  }, []);
  useEffect(() => end.current?.scrollIntoView({ behavior: "smooth" }), [msgs]);

  async function send(text: string) {
    if (!text.trim() || busy) return;
    setBusy(true);
    setInput("");
    setMsgs((m) => [...m, { role: "user", content: text }, { role: "assistant", content: "" }]);
    try {
      const res = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: text, matchId: focus }) });
      if (!res.body) throw new Error("No response");
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = dec.decode(value, { stream: true });
        setMsgs((m) => {
          const copy = [...m];
          copy[copy.length - 1] = { role: "assistant", content: copy[copy.length - 1].content + chunk };
          return copy;
        });
      }
    } catch (e) {
      setMsgs((m) => [...m.slice(0, -1), { role: "assistant", content: `Error: ${(e as Error).message}` }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card flex h-[calc(100vh-190px)] min-h-[480px] flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <span className="text-xs text-muted">Focus match:</span>
        <select value={focus ?? ""} onChange={(e) => setFocus(e.target.value ? Number(e.target.value) : null)} className="rounded-md bg-black/30 px-2 py-1 text-xs ring-1 ring-line">
          {matches.map((m) => (
            <option key={m.matchId} value={m.matchId}>
              {m.label}
            </option>
          ))}
          {!matches.length && <option value="">No analysed matches</option>}
        </select>
        {!llm && <span className="text-xs text-warn">AI key not configured — chat is disabled (see Settings).</span>}
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        {msgs.length === 0 && (
          <div className="mx-auto max-w-lg pt-10 text-center">
            <div className="text-lg font-semibold">Ask your coach</div>
            <p className="mt-1 text-sm text-muted">Answers are based on your analysed matches, findings and assignments — never on made-up events.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => send(s)} className="rounded-full border border-line px-3 py-1.5 text-xs text-muted hover:border-line-strong hover:text-ink">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={clsx("flex", m.role === "user" ? "justify-end" : "justify-start")}>
            <div className={clsx("max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed", m.role === "user" ? "bg-accent/20 text-ink" : "bg-white/[0.04] text-ink/90")}>
              {m.content || (busy && i === msgs.length - 1 ? <span className="animate-pulse text-muted">Reviewing your matches…</span> : "")}
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="flex gap-2 border-t border-line p-3"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="e.g. Should I have joined the fight at 24:30?"
          className="flex-1 rounded-lg bg-black/30 px-4 py-2.5 text-sm outline-none ring-1 ring-line focus:ring-accent/60"
        />
        <button disabled={busy || !input.trim()} className="rounded-lg bg-gradient-to-r from-accent to-accent-2 px-5 text-sm font-semibold text-black disabled:opacity-40">
          Send
        </button>
      </form>
    </div>
  );
}
