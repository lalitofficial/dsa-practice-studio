import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useUser } from "@clerk/react";
import { useCommunitySheets, useSheets, useSubscribeSheet } from "../lib/api";
import { SheetImportModal } from "../components/SheetImport";
import { CenteredMessage, EmptyState, ProgressRing, Spinner } from "../components/ui";

function resumeTarget(): { id: string; title: string; sheetId: string } | null {
  try {
    const raw = localStorage.getItem("dsa-last");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function Dashboard() {
  const { user } = useUser();
  const { data: sheets, isLoading, isError } = useSheets();
  const [importOpen, setImportOpen] = useState(false);

  // Command palette "New sheet…" lands here via this event.
  useEffect(() => {
    const onNew = () => setImportOpen(true);
    window.addEventListener("dsa:new-sheet", onNew);
    return () => window.removeEventListener("dsa:new-sheet", onNew);
  }, []);

  if (isLoading) {
    return (
      <CenteredMessage>
        <Spinner />
      </CenteredMessage>
    );
  }
  if (isError) {
    return <EmptyState title="Couldn't load your tracks" hint="Check your connection and try again." />;
  }
  if (!sheets || sheets.length === 0) {
    return (
      <>
        <EmptyState title="No sheets yet" hint="Create your own sheet or import one to get started." />
        <div className="flex justify-center">
          <button
            onClick={() => setImportOpen(true)}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            + New sheet
          </button>
        </div>
        {importOpen && <SheetImportModal onClose={() => setImportOpen(false)} />}
      </>
    );
  }

  const total = sheets.reduce((acc, s) => acc + s.total, 0);
  const done = sheets.reduce((acc, s) => acc + s.done, 0);
  const overall = total ? (done / total) * 100 : 0;
  const greeting = user?.firstName ? `Welcome back, ${user.firstName}` : "Welcome back";
  const last = resumeTarget();

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-6 sm:px-6">
      <section className="flex flex-col items-center gap-5 rounded-2xl border border-slate-200 bg-white p-6 sm:flex-row sm:p-8 dark:border-slate-800 dark:bg-slate-900">
        <ProgressRing value={overall} size={104} stroke={10} />
        <div className="text-center sm:text-left">
          <p className="text-sm text-slate-500 dark:text-slate-400">{greeting}</p>
          <h1 className="mt-1 text-2xl font-bold">
            {done} <span className="text-slate-400">/ {total} solved</span>
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Keep going — small daily reps beat marathons.
          </p>
        </div>
      </section>

      {last && (
        <Link
          to={`/problem/${last.id}`}
          className="flex items-center gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-4 transition-colors hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:hover:bg-indigo-500/20"
        >
          <span className="rounded-md bg-indigo-500 px-2 py-0.5 text-xs font-semibold text-white">
            Resume
          </span>
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-indigo-800 dark:text-indigo-200">
            {last.title}
          </span>
          <span className="text-indigo-400">→</span>
        </Link>
      )}

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Your tracks
          </h2>
          <button
            onClick={() => setImportOpen(true)}
            className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors"
          >
            + New sheet
          </button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {sheets.map((s) => {
            const pct = s.total ? (s.done / s.total) * 100 : 0;
            return (
              <Link
                key={s.id}
                to={`/sheet/${s.id}`}
                className="group flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 transition-colors hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700"
              >
                <ProgressRing value={pct} />
                <div className="min-w-0">
                  <h3 className="truncate text-lg font-semibold group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                    {s.label}
                  </h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {s.done} of {s.total} solved
                  </p>
                </div>
                <span className="ml-auto text-slate-300 transition-transform group-hover:translate-x-0.5 dark:text-slate-600">
                  →
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      <CommunitySection mySheetIds={new Set(sheets.map((s) => s.id))} />

      {importOpen && <SheetImportModal onClose={() => setImportOpen(false)} />}
    </div>
  );
}

/** Public sheets shared by other users — add them to your tracks with one click. */
function CommunitySection({ mySheetIds }: { mySheetIds: Set<string> }) {
  const { data: community } = useCommunitySheets();
  const subscribe = useSubscribeSheet();
  const visible = community?.filter((c) => !c.mine) ?? [];
  if (visible.length === 0) return null;

  return (
    <section>
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        Community sheets
      </h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {visible.map((c) => {
          const added = c.subscribed || mySheetIds.has(c.id);
          return (
            <div
              key={c.id}
              className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="min-w-0 flex-1">
                {added ? (
                  <Link
                    to={`/sheet/${c.id}`}
                    className="block truncate text-sm font-semibold hover:text-indigo-600 dark:hover:text-indigo-400"
                  >
                    {c.label}
                  </Link>
                ) : (
                  <span className="block truncate text-sm font-semibold">{c.label}</span>
                )}
                <span className="text-xs text-slate-500 dark:text-slate-400">{c.total} problems · shared</span>
              </div>
              <button
                onClick={() => subscribe.mutate({ sheetId: c.id, action: added ? "unsubscribe" : "subscribe" })}
                disabled={subscribe.isPending}
                className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-50 ${
                  added
                    ? "bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700"
                    : "bg-indigo-600 text-white hover:bg-indigo-700"
                }`}
              >
                {added ? "Added ✓" : "+ Add"}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
