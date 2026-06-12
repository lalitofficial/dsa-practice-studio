import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAllProblems } from "../lib/api";
import { useTheme } from "../lib/theme";
import { DifficultyBadge, Spinner } from "./ui";

type Diff = "all" | "easy" | "medium" | "hard";

function Seg({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  options: [string, string][];
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {options.map(([v, l]) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          className={`rounded-md px-2 py-0.5 text-xs font-medium transition-colors ${
            value === v
              ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300"
              : "bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700"
          }`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { toggle } = useTheme();
  const { data: problems, isLoading } = useAllProblems(open);
  const [q, setQ] = useState("");
  const [diff, setDiff] = useState<Diff>("all");
  const [sheet, setSheet] = useState<string>("all");
  const [hi, setHi] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Quick actions, searchable alongside problems.
  const commands = useMemo(
    () => [
      { id: "cmd-home", label: "Go to Home", hint: "navigate", run: () => navigate("/") },
      { id: "cmd-revision", label: "Go to Revision", hint: "navigate", run: () => navigate("/revision") },
      {
        id: "cmd-new-sheet",
        label: "New sheet — import JSON…",
        hint: "create",
        run: () => {
          navigate("/");
          setTimeout(() => window.dispatchEvent(new Event("dsa:new-sheet")), 50);
        },
      },
      { id: "cmd-theme", label: "Toggle dark / light theme", hint: "appearance", run: toggle },
    ],
    [navigate, toggle],
  );

  useEffect(() => {
    if (open) {
      setHi(0);
      const t = setTimeout(() => inputRef.current?.focus(), 0);
      return () => clearTimeout(t);
    }
  }, [open]);
  useEffect(() => setHi(0), [q, diff, sheet]);

  const sheets = useMemo(() => {
    const m = new Map<string, string>();
    problems?.forEach((p) => m.set(p.sheetId, p.sheetLabel));
    return [...m.entries()];
  }, [problems]);

  const results = useMemo(() => {
    if (!problems) return [];
    const ql = q.trim().toLowerCase();
    return problems
      .filter((p) => {
        if (diff !== "all" && p.difficulty.toLowerCase() !== diff) return false;
        if (sheet !== "all" && p.sheetId !== sheet) return false;
        if (
          ql &&
          !p.title.toLowerCase().includes(ql) &&
          !p.unit.toLowerCase().includes(ql) &&
          !p.chapter.toLowerCase().includes(ql)
        )
          return false;
        return true;
      })
      .slice(0, 60);
  }, [problems, q, diff, sheet]);

  // Commands show when they match the query (or when the query is empty,
  // before the user starts searching problems).
  const matchedCommands = useMemo(() => {
    const ql = q.trim().toLowerCase();
    if (!ql) return commands;
    return commands.filter((c) => c.label.toLowerCase().includes(ql));
  }, [commands, q]);

  const totalCount = matchedCommands.length + results.length;

  if (!open) return null;

  const go = (id: string) => {
    onClose();
    navigate(`/problem/${id}`);
  };

  const activate = (index: number) => {
    if (index < matchedCommands.length) {
      onClose();
      matchedCommands[index].run();
    } else {
      const r = results[index - matchedCommands.length];
      if (r) go(r.id);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHi((h) => Math.min(totalCount - 1, h + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHi((h) => Math.max(0, h - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      activate(hi);
    } else if (e.key === "Escape") {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-[10vh]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Search"
    >
      <div
        className="flex max-h-[80vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <div className="border-b border-slate-200 p-3 dark:border-slate-800">
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search problems, topics & commands…"
            className="w-full bg-transparent px-2 py-1.5 text-base outline-none"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={`palette-item-${hi}`}
            aria-label="Search problems, topics and commands"
          />
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Seg
              value={diff}
              onChange={(v) => setDiff(v as Diff)}
              options={[
                ["all", "Any"],
                ["easy", "Easy"],
                ["medium", "Med"],
                ["hard", "Hard"],
              ]}
            />
            {sheets.length > 1 && (
              <Seg
                value={sheet}
                onChange={setSheet}
                options={[["all", "All sheets"], ...sheets.map(([id, label]) => [id, label] as [string, string])]}
              />
            )}
          </div>
        </div>

        <div ref={listRef} id="palette-list" role="listbox" className="min-h-0 flex-1 overflow-y-auto p-1">
          {matchedCommands.length > 0 && (
            <>
              {matchedCommands.map((c, i) => (
                <button
                  key={c.id}
                  id={`palette-item-${i}`}
                  role="option"
                  aria-selected={i === hi}
                  onMouseEnter={() => setHi(i)}
                  onClick={() => activate(i)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left ${
                    i === hi ? "bg-indigo-50 dark:bg-indigo-500/15" : ""
                  }`}
                >
                  <span className="text-sm text-indigo-400">›</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{c.label}</span>
                  <span className="text-xs text-slate-400">{c.hint}</span>
                </button>
              ))}
              {results.length > 0 && <div className="mx-3 my-1 h-px bg-slate-100 dark:bg-slate-800" />}
            </>
          )}
          {isLoading ? (
            <div className="grid place-items-center py-10">
              <Spinner />
            </div>
          ) : totalCount === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">No matches</p>
          ) : (
            results.map((r, i) => {
              const idx = matchedCommands.length + i;
              return (
                <button
                  key={r.id}
                  id={`palette-item-${idx}`}
                  role="option"
                  aria-selected={idx === hi}
                  onMouseEnter={() => setHi(idx)}
                  onClick={() => go(r.id)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left ${
                    idx === hi ? "bg-indigo-50 dark:bg-indigo-500/15" : ""
                  }`}
                >
                  <span className={`text-sm ${r.done ? "text-emerald-500" : "text-slate-300 dark:text-slate-600"}`}>
                    {r.done ? "✓" : "○"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{r.title}</span>
                    <span className="block truncate text-xs text-slate-400">
                      {r.sheetLabel} · {r.unit}
                    </span>
                  </span>
                  <DifficultyBadge value={r.difficulty} />
                </button>
              );
            })
          )}
        </div>

        <div className="border-t border-slate-200 px-3 py-2 text-xs text-slate-400 dark:border-slate-800">
          ↑↓ navigate · ↵ open · esc close
        </div>
      </div>
    </div>
  );
}
