import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useParams } from "react-router-dom";
import DOMPurify from "dompurify";
import { useLeetCodeStatement, useProblem, useProblems, useUpdateProgress } from "../lib/api";
import { leetcodeSlug } from "../lib/leetcode";
import { ProblemWorkspace } from "../components/ProblemWorkspace";
import { CenteredMessage, EmptyState, Spinner } from "../components/ui";

function youtubeEmbed(url: string): string | null {
  try {
    const u = new URL(url);
    let id = "";
    if (u.hostname.includes("youtu.be")) id = u.pathname.slice(1);
    else if (u.searchParams.get("v")) id = u.searchParams.get("v") ?? "";
    else if (u.pathname.startsWith("/embed/")) id = u.pathname.split("/embed/")[1];
    if (!id) return null;
    const t = u.searchParams.get("t") || u.searchParams.get("start");
    const start = t ? parseInt(t, 10) : NaN;
    return `https://www.youtube.com/embed/${id}${Number.isFinite(start) ? `?start=${start}` : ""}`;
  } catch {
    return null;
  }
}

export default function ProblemView() {
  const { problemId } = useParams();
  const { data: problem, isLoading, isError } = useProblem(problemId);
  const { data: siblings } = useProblems(problem?.sheetId);
  const update = useUpdateProgress();

  const slug = problem?.leetcodeUrl ? leetcodeSlug(problem.leetcodeUrl) : undefined;
  const statementQuery = useLeetCodeStatement(slug);
  const cleanHtml = useMemo(
    () => (statementQuery.data?.content ? DOMPurify.sanitize(statementQuery.data.content) : ""),
    [statementQuery.data],
  );
  const storedHtml = useMemo(
    () => (problem?.statement ? DOMPurify.sanitize(problem.statement) : ""),
    [problem?.statement],
  );

  const noteTimer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    if (problem) {
      localStorage.setItem(
        "dsa-last",
        JSON.stringify({ id: problem.id, title: problem.title, sheetId: problem.sheetId }),
      );
    }
  }, [problem]);

  if (isLoading) {
    return (
      <CenteredMessage>
        <Spinner />
      </CenteredMessage>
    );
  }
  if (isError || !problem) {
    return <EmptyState title="Problem not found" hint="It may have been removed or the link is wrong." />;
  }

  const sheetId = problem.sheetId;
  const solutionsUrl = problem.leetcodeUrl
    ? problem.leetcodeUrl.replace(/\/+$/, "") + "/solutions/"
    : "";
  const statementHtml = cleanHtml || storedHtml;
  const embed = problem.youtubeUrl ? youtubeEmbed(problem.youtubeUrl) : null;

  const onNoteDocChange = ({ json, text }: { json: string; text: string }) => {
    clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => {
      update.mutate({ problemId: problem.id, sheetId, patch: { noteDoc: json, note: text } });
    }, 700);
  };

  const idx = siblings?.findIndex((p) => p.id === problem.id) ?? -1;
  const prev = idx > 0 ? siblings![idx - 1] : null;
  const next = siblings && idx >= 0 && idx < siblings.length - 1 ? siblings[idx + 1] : null;

  return (
    <div className="flex h-full flex-col relative">
      {/* Full-screen workspace with no top bar - problem title goes in the panel */}
      <div className="min-h-0 flex-1 overflow-hidden">
        <ProblemWorkspace
          problem={problem}
          statementHtml={statementHtml}
          statementLoading={statementQuery.isLoading && !storedHtml}
          premium={statementQuery.data?.premium}
          tags={cleanHtml ? statementQuery.data?.tags : undefined}
          embed={embed}
          solutionsUrl={solutionsUrl}
          onNoteDocChange={onNoteDocChange}
          onToggleStar={() =>
            update.mutate({ problemId: problem.id, sheetId, patch: { starred: !problem.starred } })
          }
          onToggleDone={() =>
            update.mutate({ problemId: problem.id, sheetId, patch: { done: !problem.done } })
          }
          onAccepted={() => {
            if (!problem.done) update.mutate({ problemId: problem.id, sheetId, patch: { done: true } });
          }}
        />
      </div>

      {/* LeetCode-style contextual topbar content (portaled into the AppShell header) */}
      <TopbarNav
        sheetId={sheetId}
        prevId={prev?.id}
        nextId={next?.id}
        siblings={siblings}
        currentId={problem.id}
      />
    </div>
  );
}

/** Portals "Problem List / ◀ ▶ / shuffle" into #topbar-left and Run/Submit into #topbar-center. */
function TopbarNav({
  sheetId,
  prevId,
  nextId,
  siblings,
  currentId,
}: {
  sheetId: string;
  prevId?: string;
  nextId?: string;
  siblings?: { id: string; done: boolean }[];
  currentId: string;
}) {
  const navigate = useNavigate();
  const [left, setLeft] = useState<HTMLElement | null>(null);
  const [center, setCenter] = useState<HTMLElement | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    setLeft(document.getElementById("topbar-left"));
    setCenter(document.getElementById("topbar-center"));
  }, []);

  // Editor broadcasts run state so these buttons can disable while running.
  useEffect(() => {
    const onState = (e: Event) => setRunning(!!(e as CustomEvent).detail?.pending);
    window.addEventListener("dsa:run-state", onState);
    return () => window.removeEventListener("dsa:run-state", onState);
  }, []);

  const shuffle = () => {
    const pool = (siblings ?? []).filter((p) => p.id !== currentId && !p.done);
    const pick = pool.length
      ? pool[Math.floor(Math.random() * pool.length)]
      : (siblings ?? []).find((p) => p.id !== currentId);
    if (pick) navigate(`/problem/${pick.id}`);
  };

  const iconBtn =
    "grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent dark:text-slate-400 dark:hover:bg-slate-800 transition-colors";

  const leftContent = (
    <>
      <span className="mx-1 hidden h-4 w-px bg-slate-200 sm:block dark:bg-slate-800" />
      <Link
        to={`/sheet/${sheetId}`}
        className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        title="Back to problem list"
      >
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M4 6h16M4 12h16M4 18h10" strokeLinecap="round" />
        </svg>
        <span className="hidden md:inline">Problem List</span>
      </Link>
      <button
        onClick={() => prevId && navigate(`/problem/${prevId}`)}
        disabled={!prevId}
        className={iconBtn}
        title="Previous problem"
      >
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="m15 18-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <button
        onClick={() => nextId && navigate(`/problem/${nextId}`)}
        disabled={!nextId}
        className={iconBtn}
        title="Next problem"
      >
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="m9 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <button onClick={shuffle} className={iconBtn} title="Random unsolved problem">
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </>
  );

  const centerContent = (
    <>
      <button
        onClick={() => window.dispatchEvent(new Event("dsa:run"))}
        disabled={running}
        className="flex items-center gap-1.5 rounded-lg bg-slate-100 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 disabled:opacity-50 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors"
        title="Run code (⌘/Ctrl+Enter)"
      >
        {running ? (
          <span className="inline-block size-3 animate-spin rounded-full border-2 border-slate-400 border-t-transparent" />
        ) : (
          <svg className="size-3" fill="currentColor" viewBox="0 0 24 24">
            <path d="M8 5v14l11-7z" />
          </svg>
        )}
        Run
      </button>
      <button
        onClick={() => window.dispatchEvent(new Event("dsa:submit"))}
        disabled={running}
        className="flex items-center gap-1.5 rounded-lg bg-emerald-100 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-200 disabled:opacity-50 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25 transition-colors"
        title="Submit — exit code 0 marks the problem solved"
      >
        <svg className="size-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
          <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Submit
      </button>
    </>
  );

  return (
    <>
      {left && createPortal(leftContent, left)}
      {center && createPortal(centerContent, center)}
    </>
  );
}
