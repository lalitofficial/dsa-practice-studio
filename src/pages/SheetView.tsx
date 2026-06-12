import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  useDeleteSheet,
  useProblems,
  useSetSheetPublic,
  useSheets,
  useSubscribeSheet,
  useUpdateProgress,
} from "../lib/api";
import { CenteredMessage, DifficultyBadge, EmptyState, Spinner } from "../components/ui";
import type { Problem, Sheet, SheetImportFile } from "../lib/types";

/** Downloads the sheet (with the caller's notes) in the import format. */
function exportSheet(sheet: Sheet | undefined, sheetId: string, problems: Problem[]) {
  const file: SheetImportFile = {
    label: sheet?.label ?? sheetId,
    sourceUrl: sheet?.sourceUrl || undefined,
    problems: problems.map((p) => ({
      title: p.title,
      unit: p.unit,
      chapter: p.chapter,
      difficulty: p.difficulty || undefined,
      leetcodeUrl: p.leetcodeUrl || undefined,
      youtubeUrl: p.youtubeUrl || undefined,
      resourceUrl: p.resourceUrl || undefined,
      note: p.note || undefined,
    })),
  };
  const blob = new Blob([JSON.stringify(file, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${(sheet?.label ?? sheetId).replace(/[^\w-]+/g, "-").toLowerCase()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

type StatusFilter = "all" | "todo" | "done";
type DiffFilter = "all" | "easy" | "medium" | "hard";

export default function SheetView() {
  const { sheetId } = useParams();
  const { data: problems, isLoading, isError } = useProblems(sheetId);
  const { data: sheets } = useSheets();
  const sheet = sheets?.find((s) => s.id === sheetId);
  const navigate = useNavigate();
  const setPublic = useSetSheetPublic();
  const del = useDeleteSheet();
  const subscribe = useSubscribeSheet();

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [diff, setDiff] = useState<DiffFilter>("all");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => {
    if (!problems) return [];
    const q = query.trim().toLowerCase();
    return problems.filter((p) => {
      if (status === "done" && !p.done) return false;
      if (status === "todo" && p.done) return false;
      if (diff !== "all" && p.difficulty.toLowerCase() !== diff) return false;
      if (q && !p.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [problems, query, status, diff]);

  const grouped = useMemo(() => {
    const units = new Map<string, Map<string, Problem[]>>();
    for (const p of filtered) {
      if (!units.has(p.unit)) units.set(p.unit, new Map());
      const chapters = units.get(p.unit)!;
      if (!chapters.has(p.chapter)) chapters.set(p.chapter, []);
      chapters.get(p.chapter)!.push(p);
    }
    return units;
  }, [filtered]);

  if (isLoading) {
    return (
      <CenteredMessage>
        <Spinner />
      </CenteredMessage>
    );
  }
  if (isError || !problems) {
    return <EmptyState title="Couldn't load problems" hint="Try refreshing the page." />;
  }

  const done = problems.filter((p) => p.done).length;
  const pct = problems.length ? Math.round((done / problems.length) * 100) : 0;

  const toggleUnit = (unit: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      next.has(unit) ? next.delete(unit) : next.add(unit);
      return next;
    });

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <div>
        <Link to="/" className="text-sm text-slate-500 hover:text-indigo-600 dark:text-slate-400">
          ← All tracks
        </Link>
        <div className="mt-2 flex items-end justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold">{sheet?.label ?? sheetId}</h1>
            {sheet?.sourceUrl && (
              <a
                href={sheet.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              >
                Source ↗
              </a>
            )}
            <button
              onClick={() => problems && exportSheet(sheet, sheetId!, problems)}
              className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700"
              title="Download this sheet (with your notes) as importable JSON"
            >
              Export
            </button>
            {sheet?.mine && (
              <>
                <button
                  onClick={() => setPublic.mutate({ id: sheet.id, public: !sheet.isPublic })}
                  disabled={setPublic.isPending}
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors ${
                    sheet.isPublic
                      ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300"
                      : "bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700"
                  }`}
                  title={sheet.isPublic ? "Shared in Community — click to make private" : "Private — click to share in Community"}
                >
                  {sheet.isPublic ? "Public" : "Private"}
                </button>
                <button
                  onClick={() => {
                    if (window.confirm(`Delete "${sheet.label}" and all its problems? This can't be undone.`))
                      del.mutate(sheet.id, { onSuccess: () => navigate("/") });
                  }}
                  disabled={del.isPending}
                  className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-600 hover:bg-rose-100 dark:bg-rose-500/10 dark:text-rose-400 dark:hover:bg-rose-500/20"
                >
                  Delete
                </button>
              </>
            )}
            {sheet?.subscribed && !sheet.mine && (
              <button
                onClick={() =>
                  subscribe.mutate({ sheetId: sheet.id, action: "unsubscribe" }, { onSuccess: () => navigate("/") })
                }
                className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700"
                title="Remove this community sheet from your tracks (your progress is kept)"
              >
                Remove
              </button>
            )}
          </div>
          <span className="shrink-0 text-sm font-medium text-slate-500 dark:text-slate-400">
            {done}/{problems.length} · {pct}%
          </span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {/* Filters */}
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white/90 p-2 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search problems…"
          className="min-w-[8rem] flex-1 rounded-lg border border-slate-200 bg-transparent px-3 py-1.5 text-sm outline-none focus:border-indigo-400 dark:border-slate-700"
        />
        <Segmented
          value={status}
          onChange={(v) => setStatus(v as StatusFilter)}
          options={[
            ["all", "All"],
            ["todo", "Todo"],
            ["done", "Done"],
          ]}
        />
        <Segmented
          value={diff}
          onChange={(v) => setDiff(v as DiffFilter)}
          options={[
            ["all", "Any"],
            ["easy", "Easy"],
            ["medium", "Med"],
            ["hard", "Hard"],
          ]}
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="No problems match" hint="Adjust your search or filters." />
      ) : (
        <div className="space-y-4">
          {[...grouped.entries()].map(([unit, chapters]) => {
            const unitProblems = [...chapters.values()].flat();
            const unitDone = unitProblems.filter((p) => p.done).length;
            const isCollapsed = collapsed.has(unit);
            return (
              <section
                key={unit}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
              >
                <button
                  onClick={() => toggleUnit(unit)}
                  className="flex w-full items-center gap-3 px-5 py-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <span className={`text-slate-400 transition-transform ${isCollapsed ? "" : "rotate-90"}`}>
                    ▶
                  </span>
                  <span className="text-base font-semibold">{unit}</span>
                  <span className="ml-auto text-sm text-slate-500 dark:text-slate-400">
                    {unitDone}/{unitProblems.length}
                  </span>
                </button>
                {!isCollapsed && (
                  <div className="border-t border-slate-100 dark:border-slate-800">
                    {[...chapters.entries()].map(([chapter, items]) => (
                      <div key={chapter}>
                        <p className="bg-slate-50 px-5 py-2 text-sm font-medium uppercase tracking-wide text-slate-400 dark:bg-slate-800/40">
                          {chapter}
                        </p>
                        <ul>
                          {items.map((p) => (
                            <ProblemRow key={p.id} problem={p} sheetId={sheetId!} />
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Segmented({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  options: [string, string][];
}) {
  return (
    <div className="flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
      {options.map(([val, label]) => (
        <button
          key={val}
          onClick={() => onChange(val)}
          className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
            value === val
              ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white"
              : "text-slate-500 dark:text-slate-400"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function ProblemRow({ problem, sheetId }: { problem: Problem; sheetId: string }) {
  const update = useUpdateProgress();
  return (
    <li className="flex items-center gap-4 border-t border-slate-100 px-5 py-3.5 first:border-t-0 dark:border-slate-800">
      <input
        type="checkbox"
        checked={problem.done}
        onChange={() => update.mutate({ problemId: problem.id, sheetId, patch: { done: !problem.done } })}
        className="size-5 shrink-0 cursor-pointer accent-indigo-500"
        aria-label={problem.done ? "Mark as not done" : "Mark as done"}
      />
      <Link
        to={`/problem/${problem.id}`}
        className={`min-w-0 flex-1 truncate text-[15px] hover:text-indigo-600 dark:hover:text-indigo-400 ${
          problem.done ? "text-slate-400 line-through" : ""
        }`}
      >
        {problem.title}
      </Link>
      <DifficultyBadge value={problem.difficulty} />
      <button
        onClick={() => update.mutate({ problemId: problem.id, sheetId, patch: { starred: !problem.starred } })}
        className={`shrink-0 text-xl leading-none ${
          problem.starred ? "text-amber-400" : "text-slate-300 hover:text-amber-400 dark:text-slate-600"
        }`}
        aria-label={problem.starred ? "Unstar" : "Star"}
        title={problem.starred ? "Unstar" : "Star"}
      >
        {problem.starred ? "★" : "☆"}
      </button>
    </li>
  );
}
