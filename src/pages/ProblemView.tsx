import { useEffect, useMemo, useRef } from "react";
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
  const navigate = useNavigate();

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
        />
      </div>

      {/* Floating bottom-right navigation */}
      <div className="absolute bottom-6 right-6 z-10 flex items-center gap-3">
        {prev && (
          <NavBtn to={prev ? `/problem/${prev.id}` : undefined} label="◀ Prev" />
        )}
        {next && (
          <button
            onClick={() => {
              update.mutate({ problemId: problem.id, sheetId, patch: { done: true } });
              navigate(`/problem/${next.id}`);
            }}
            className="flex items-center gap-2 rounded-lg bg-gradient-to-r from-indigo-600 to-indigo-700 px-5 py-2.5 text-sm font-bold text-white hover:from-indigo-700 hover:to-indigo-800 shadow-xl hover:shadow-2xl transition-all"
            title="Mark solved and go to next"
          >
            <span>Next</span>
            <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
              <path d="M8.59 16.59L10 18l6-6-6-6-1.41 1.41L13.17 12l-4.58 4.59z" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}

function NavBtn({ to, label }: { to?: string; label: string }) {
  if (!to) {
    return <span className="rounded-lg px-2.5 py-1 text-slate-300 dark:text-slate-700">{label}</span>;
  }
  return (
    <Link
      to={to}
      className="rounded-lg px-2.5 py-1 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
    >
      {label}
    </Link>
  );
}
