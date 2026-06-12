import { useEffect, useMemo, useRef, useState } from "react";
import DOMPurify from "dompurify";
import { marked } from "marked";
import CodeMirror from "@uiw/react-codemirror";
import { EditorView } from "@codemirror/view";
import { python } from "@codemirror/lang-python";
import { cpp } from "@codemirror/lang-cpp";
import { java } from "@codemirror/lang-java";
import { javascript } from "@codemirror/lang-javascript";
import { githubDark, githubLight } from "@uiw/codemirror-theme-github";
import { ApiError, useRunCode, useSaveSolution, useSolutions } from "../lib/api";
import {
  explainError,
  listOllamaModels,
  ollamaUrl,
  reviewCode,
  setStoredModel,
  storedModel,
  warmOllama,
} from "../lib/ollama";
import { useTheme } from "../lib/theme";
import { Spinner } from "./ui";
import type { Language } from "../lib/types";

const LANGS: Record<Language, { label: string; ext: () => unknown; starter: string }> = {
  python: {
    label: "Python",
    ext: python,
    starter: "class Solution:\n    def solve(self):\n        pass\n",
  },
  cpp: {
    label: "C++",
    ext: cpp,
    starter: "#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    \n    return 0;\n}\n",
  },
  java: {
    label: "Java",
    ext: java,
    starter: "public class Main {\n    public static void main(String[] args) {\n        \n    }\n}\n",
  },
  javascript: {
    label: "JavaScript",
    ext: javascript,
    starter: "function solve() {\n  \n}\n",
  },
};
const LANG_ORDER: Language[] = ["python", "cpp", "java", "javascript"];
const LANG_KEY = "dsa-lang";
const FONT_KEY = "dsa-fontsize";
const WRAP_KEY = "dsa-wrap";

function storedLang(): Language {
  const v = localStorage.getItem(LANG_KEY) as Language | null;
  return v && v in LANGS ? v : "python";
}
function starterFor(lang: Language) {
  return LANGS[lang].starter;
}

interface EditorPanelProps {
  problemId: string;
  leetcodeUrl?: string;
  onAccepted?: () => void;
  problemTitle?: string;
  problemStatement?: string;
}

export function EditorPanel(props: EditorPanelProps) {
  const { data: solutions, isLoading } = useSolutions(props.problemId);
  if (isLoading || !solutions) {
    return (
      <div className="grid h-full place-items-center rounded-xl border border-slate-200 dark:border-slate-800">
        <Spinner />
      </div>
    );
  }
  return <EditorInner {...props} initial={solutions} />;
}

function EditorInner({
  problemId,
  leetcodeUrl,
  initial,
  onAccepted,
  problemTitle,
  problemStatement,
}: EditorPanelProps & { initial: Record<string, string> }) {
  const { isDark } = useTheme();
  const save = useSaveSolution();

  const [lang, setLang] = useState<Language>(storedLang);
  const [savedMap, setSavedMap] = useState<Record<string, string>>({ ...initial });
  const draftsRef = useRef<Record<string, string>>({ ...initial });
  const [value, setValue] = useState<string>(() => initial[storedLang()] ?? starterFor(storedLang()));
  const timerRef = useRef<ReturnType<typeof setTimeout>>();

  const [fullscreen, setFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [fontSize, setFontSize] = useState<number>(() => {
    const v = Number(localStorage.getItem(FONT_KEY));
    return Number.isFinite(v) && v >= 11 && v <= 24 ? v : 14;
  });
  const [wrap, setWrap] = useState<boolean>(() => localStorage.getItem(WRAP_KEY) === "1");
  const run = useRunCode();
  const [consoleOpen, setConsoleOpen] = useState(true); // Default to open for compiled languages
  const [stdin, setStdin] = useState("");
  const [consoleHeight, setConsoleHeight] = useState(240); // Increased for split view
  const [showHelp, setShowHelp] = useState(false);
  const [verdict, setVerdict] = useState<null | "accepted" | "failed">(null);
  const [aiMode, setAiMode] = useState<null | "explain" | "review">(null);
  const resizeRef = useRef<HTMLDivElement>(null);
  const consoleResizeRef = useRef<HTMLDivElement>(null);
  const [splitRatio, setSplitRatio] = useState(0.5); // 50/50 split

  useEffect(() => localStorage.setItem(FONT_KEY, String(fontSize)), [fontSize]);
  useEffect(() => localStorage.setItem(WRAP_KEY, wrap ? "1" : "0"), [wrap]);
  useEffect(() => {
    document.body.style.overflow = fullscreen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [fullscreen]);

  // Keyboard shortcuts: Cmd/Ctrl+J to toggle console
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setConsoleOpen((o) => !o);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // Console resize handler
  useEffect(() => {
    if (!consoleOpen || !resizeRef.current) return;

    const handleMouseDown = (e: MouseEvent) => {
      e.preventDefault();
      const startY = e.clientY;
      const startHeight = consoleHeight;

      const handleMouseMove = (moveEvent: MouseEvent) => {
        const diff = startY - moveEvent.clientY; // negative = dragging up (increasing height)
        const newHeight = Math.max(100, Math.min(500, startHeight + diff));
        setConsoleHeight(newHeight);
      };

      const handleMouseUp = () => {
        document.removeEventListener("mousemove", handleMouseMove);
        document.removeEventListener("mouseup", handleMouseUp);
      };

      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
    };

    const divider = resizeRef.current;
    divider.addEventListener("mousedown", handleMouseDown);
    return () => divider.removeEventListener("mousedown", handleMouseDown);
  }, [consoleOpen, consoleHeight]);

  // Horizontal split resize handler (input/output divider)
  useEffect(() => {
    if (!consoleOpen || !consoleResizeRef.current) return;

    const handleMouseDown = (e: MouseEvent) => {
      e.preventDefault();
      const startX = e.clientX;
      const startRatio = splitRatio;

      const handleMouseMove = (moveEvent: MouseEvent) => {
        const diff = moveEvent.clientX - startX;
        const containerWidth = consoleResizeRef.current?.parentElement?.offsetWidth || 400;
        const newRatio = Math.max(0.2, Math.min(0.8, startRatio + diff / containerWidth));
        setSplitRatio(newRatio);
      };

      const handleMouseUp = () => {
        document.removeEventListener("mousemove", handleMouseMove);
        document.removeEventListener("mouseup", handleMouseUp);
      };

      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
    };

    const divider = consoleResizeRef.current;
    divider.addEventListener("mousedown", handleMouseDown);
    return () => divider.removeEventListener("mousedown", handleMouseDown);
  }, [consoleOpen, splitRatio]);

  const flush = (l: Language, code: string) => {
    if (code === savedMap[l]) return;
    save.mutate(
      { problemId, language: l, code },
      { onSuccess: () => setSavedMap((m) => ({ ...m, [l]: code })) },
    );
  };

  const scheduleSave = (l: Language, code: string) => {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => flush(l, code), 700);
  };

  const onChange = (next: string) => {
    setValue(next);
    draftsRef.current[lang] = next;
    scheduleSave(lang, next);
  };

  const switchLang = (next: Language) => {
    clearTimeout(timerRef.current);
    flush(lang, draftsRef.current[lang] ?? value);
    localStorage.setItem(LANG_KEY, next);
    setLang(next);
    setVerdict(null);
    setValue(draftsRef.current[next] ?? savedMap[next] ?? starterFor(next));
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  const resetCode = () => {
    if (!window.confirm(`Reset ${LANGS[lang].label} to the starter template? Your saved code for it will be overwritten.`))
      return;
    const s = starterFor(lang);
    setValue(s);
    draftsRef.current[lang] = s;
    flush(lang, s);
  };

  const copyAndOpenLeetCode = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      /* ignore */
    }
    if (leetcodeUrl) window.open(leetcodeUrl, "_blank", "noopener,noreferrer");
  };

  const runCode = () => {
    if (run.isPending) return;
    setVerdict(null);
    setAiMode(null);
    setConsoleOpen(true);
    run.mutate({ language: lang, code: draftsRef.current[lang] ?? value, stdin });
  };

  // Submit = save + run; exit code 0 marks the problem solved.
  const submitCode = () => {
    if (run.isPending) return;
    const code = draftsRef.current[lang] ?? value;
    flush(lang, code);
    setVerdict(null);
    setAiMode(null);
    setConsoleOpen(true);
    run.mutate(
      { language: lang, code, stdin },
      {
        onSuccess: (d) => {
          if (d.code === 0) {
            setVerdict("accepted");
            onAccepted?.();
          } else {
            setVerdict("failed");
          }
        },
        onError: () => setVerdict("failed"),
      },
    );
  };

  // Bridge for the topbar Run/Submit buttons (portaled into the AppShell header).
  // No dep array: handlers must close over current lang/value/stdin.
  useEffect(() => {
    const onRun = () => runCode();
    const onSubmit = () => submitCode();
    window.addEventListener("dsa:run", onRun);
    window.addEventListener("dsa:submit", onSubmit);
    return () => {
      window.removeEventListener("dsa:run", onRun);
      window.removeEventListener("dsa:submit", onSubmit);
    };
  });
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("dsa:run-state", { detail: { pending: run.isPending } }));
  }, [run.isPending]);

  // Pre-load the local Ollama model as soon as a run fails, so the
  // explanation starts generating immediately if the user clicks Explain.
  const failed = !run.isPending && (run.isError || (run.data != null && run.data.code !== 0));
  useEffect(() => {
    if (failed) warmOllama();
  }, [failed]);

  // Esc exits fullscreen; Cmd/Ctrl+S force-saves; Cmd/Ctrl+Enter runs code
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && fullscreen) setFullscreen(false);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        flush(lang, draftsRef.current[lang] ?? value);
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        runCode();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullscreen, lang, value, stdin]);

  const extensions = useMemo(() => {
    const list: unknown[] = [LANGS[lang].ext()];
    if (wrap) list.push(EditorView.lineWrapping);
    list.push(EditorView.theme({ "&": { fontSize: `${fontSize}px` } }));
    return list as never[];
  }, [lang, wrap, fontSize]);

  const dirty = value !== (savedMap[lang] ?? starterFor(lang));
  const status = save.isPending ? "Saving…" : dirty ? "Unsaved" : "Saved";

  const runOutput = run.isError
    ? run.error instanceof ApiError
      ? [run.error.message, run.error.detail].filter(Boolean).join("\n")
      : (run.error as Error)?.message || "Run failed"
    : run.data
      ? [
          run.data.compileOutput && `# compile\n${run.data.compileOutput}`,
          run.data.stdout,
          run.data.stderr && `# stderr\n${run.data.stderr}`,
        ]
          .filter(Boolean)
          .join("\n") || "(no output)"
      : run.isPending
        ? "Running…"
        : "";

  const action =
    "rounded-md px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800";
  const actionActive =
    "rounded-md px-2 py-1 text-xs font-medium bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300";

  const panel = (
    <div className="flex h-full flex-col overflow-hidden bg-white dark:bg-slate-900">
      <div className="flex flex-nowrap items-center gap-1 border-b border-slate-200 px-2 py-1.5 dark:border-slate-800 overflow-x-auto shrink-0 bg-slate-50 dark:bg-slate-800/50">
        {/* Borderless language dropdown, LeetCode style */}
        <select
          value={lang}
          onChange={(e) => switchLang(e.target.value as Language)}
          className="rounded-md bg-transparent px-1.5 py-1 text-xs font-medium text-slate-600 outline-none hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-700/60 cursor-pointer"
          title="Programming language"
        >
          {LANG_ORDER.map((l) => (
            <option key={l} value={l}>
              {LANGS[l].label}
            </option>
          ))}
        </select>

        {/* Run/Submit live in the topbar on desktop; show here only when the
            topbar is unreachable (mobile or editor fullscreen). */}
        <div className={`${fullscreen ? "flex" : "flex sm:hidden"} items-center gap-1`}>
          <div className="mx-1 h-4 w-px bg-slate-300 dark:bg-slate-700" />
          <button
            onClick={runCode}
            disabled={run.isPending}
            className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-200/60 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-700/60 transition-colors"
            title="Run code (⌘/Ctrl+Enter)"
          >
            {run.isPending ? (
              <span className="inline-block size-3 animate-spin rounded-full border-2 border-slate-400 border-t-transparent" />
            ) : (
              <svg className="size-3" fill="currentColor" viewBox="0 0 24 24">
                <path d="M8 5v14l11-7z" />
              </svg>
            )}
            Run
          </button>
          <button
            onClick={submitCode}
            disabled={run.isPending}
            className="flex items-center gap-1.5 rounded-md bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-200 disabled:opacity-50 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25 transition-colors"
            title="Save and run — exit code 0 marks the problem solved"
          >
            <svg className="size-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
              <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Submit
          </button>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={() => setFontSize((s) => Math.max(11, s - 1))}
            className={action}
            title="Decrease font size"
          >
            A−
          </button>
          <button
            onClick={() => setFontSize((s) => Math.min(24, s + 1))}
            className={action}
            title="Increase font size"
          >
            A+
          </button>
          <button onClick={() => setWrap((w) => !w)} className={`${wrap ? actionActive : action} hidden sm:block`} title="Toggle word wrap">
            Wrap
          </button>
          <button onClick={copyCode} className={`${action} hidden sm:block`} title="Copy code">
            {copied ? "Copied!" : "Copy"}
          </button>
          <button onClick={resetCode} className={`${action} hidden sm:block`} title="Reset to starter template">
            Reset
          </button>
          {leetcodeUrl && (
            <button
              onClick={copyAndOpenLeetCode}
              className="hidden sm:block rounded-md bg-amber-500 px-2 py-1 text-xs font-medium text-white hover:bg-amber-600"
              title="Copy your code and open the problem on LeetCode"
            >
              Copy → LeetCode ↗
            </button>
          )}
          <button
            onClick={() => setShowHelp(!showHelp)}
            className={showHelp ? actionActive : action}
            title="Show keyboard shortcuts"
          >
            ?
          </button>
          <button
            onClick={() => setFullscreen((f) => !f)}
            className={action}
            title={fullscreen ? "Exit fullscreen (Esc)" : "Fullscreen"}
          >
            {fullscreen ? <CompressIcon /> : <ExpandIcon />}
          </button>
          <span
            className={`ml-1 w-14 text-right text-xs ${
              dirty || save.isPending ? "text-amber-600 dark:text-amber-400" : "text-slate-400"
            }`}
          >
            {status}
          </span>
        </div>
      </div>

      <div className="min-h-0 flex-1">
        <CodeMirror
          value={value}
          className="h-full"
          height="100%"
          theme={isDark ? githubDark : githubLight}
          extensions={extensions}
          onChange={onChange}
          onBlur={() => flush(lang, draftsRef.current[lang] ?? value)}
          basicSetup={{ tabSize: 2, highlightActiveLine: true, autocompletion: true }}
        />
      </div>

      {consoleOpen && (
        <div className="flex shrink-0 flex-col border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/30" style={{ height: `${consoleHeight}px` }}>
          {/* Vertical resize handle */}
          <div
            ref={resizeRef}
            className="h-1 shrink-0 cursor-row-resize bg-slate-300 hover:bg-slate-400 dark:bg-slate-700 dark:hover:bg-slate-600 transition-colors"
            title="Drag to resize console (or use ⌘/Ctrl+J to toggle)"
          />

          {/* Console header */}
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2 text-xs dark:border-slate-800 shrink-0">
            <div className="flex items-center gap-3">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Console</span>
              <div className="h-4 w-px bg-slate-300 dark:bg-slate-600" />
              {run.isPending && <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <span className="animate-spin">⟳</span> Running…
              </span>}
              {!run.isPending && run.data && (
                <span
                  className={`font-semibold ${
                    run.data.code === 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {run.data.code === 0 ? "✓" : "✕"} Exit {run.data.code}
                </span>
              )}
              {!run.isPending && verdict === "accepted" && (
                <span className="rounded bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                  Accepted — marked solved
                </span>
              )}
              {!run.isPending && verdict === "failed" && (
                <span className="rounded bg-rose-100 px-2 py-0.5 font-semibold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                  Submission failed — check output
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {failed && aiMode !== "explain" && (
                <button
                  onClick={() => setAiMode("explain")}
                  className="rounded bg-indigo-100 px-2 py-0.5 font-semibold text-indigo-700 hover:bg-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25 transition-colors"
                  title="Explain this error with your local Ollama model"
                >
                  ✨ Explain
                </button>
              )}
              {aiMode !== "review" && (
                <button
                  onClick={() => {
                    warmOllama();
                    setAiMode("review");
                  }}
                  className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors"
                  title="AI judge: correctness, complexity, edge cases (local Ollama)"
                >
                  ✨ Review
                </button>
              )}
              <button
                onClick={() => setConsoleOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                title="Close console (⌘/Ctrl+J)"
              >
                ✕
              </button>
            </div>
          </div>

          {aiMode ? (
            <AiPane
              key={aiMode}
              mode={aiMode}
              language={lang}
              code={draftsRef.current[lang] ?? value}
              output={runOutput}
              problemTitle={problemTitle}
              problemStatement={problemStatement}
              onClose={() => setAiMode(null)}
            />
          ) : (
          /* Split panel: Input | Output */
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {/* Input panel */}
            <div className="flex flex-col overflow-hidden" style={{ width: `${splitRatio * 100}%` }}>
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400 shrink-0">
                Input
              </div>
              <textarea
                value={stdin}
                onChange={(e) => setStdin(e.target.value)}
                placeholder="Provide input to your program…"
                className="min-h-0 flex-1 resize-none bg-white p-3 font-mono text-xs outline-none dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            {/* Horizontal resize handle */}
            <div
              ref={consoleResizeRef}
              className="w-1 shrink-0 cursor-col-resize bg-slate-300 hover:bg-slate-400 dark:bg-slate-700 dark:hover:bg-slate-600 transition-colors"
              title="Drag to resize panels"
            />

            {/* Output panel */}
            <div className="flex flex-col overflow-hidden" style={{ width: `${(1 - splitRatio) * 100}%` }}>
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400 shrink-0">
                Output
              </div>
              <pre className="min-h-0 flex-1 overflow-auto bg-white p-3 font-mono text-xs text-slate-700 dark:bg-slate-900 dark:text-slate-300 whitespace-pre-wrap break-words">
                {runOutput || "(no output)"}
              </pre>
            </div>
          </div>
          )}
        </div>
      )}
    </div>
  );

  const helpContent = (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 dark:bg-black/70 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-lg max-w-md w-full max-h-96 overflow-y-auto shadow-xl">
        <div className="sticky top-0 bg-slate-50 dark:bg-slate-800 px-6 py-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Keyboard Shortcuts</h2>
          <button
            onClick={() => setShowHelp(false)}
            className="text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
          >
            ✕
          </button>
        </div>
        <div className="px-6 py-4 space-y-3">
          <div className="space-y-2">
            <div className="font-semibold text-slate-900 dark:text-white text-sm">Code Editing</div>
            <div className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
              <div className="flex justify-between"><span>Run Code</span><kbd className="bg-slate-200 dark:bg-slate-700 px-2 py-0.5 rounded">⌘/Ctrl+Enter</kbd></div>
              <div className="flex justify-between"><span>Toggle Console</span><kbd className="bg-slate-200 dark:bg-slate-700 px-2 py-0.5 rounded">⌘/Ctrl+J</kbd></div>
              <div className="flex justify-between"><span>Save Code</span><kbd className="bg-slate-200 dark:bg-slate-700 px-2 py-0.5 rounded">⌘/Ctrl+S</kbd></div>
              <div className="flex justify-between"><span>Exit Fullscreen</span><kbd className="bg-slate-200 dark:bg-slate-700 px-2 py-0.5 rounded">Esc</kbd></div>
            </div>
          </div>
          <div className="space-y-2 pt-2">
            <div className="font-semibold text-slate-900 dark:text-white text-sm">Tips</div>
            <div className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
              <p>✓ Code is auto-saved every 700ms</p>
              <p>✓ Drag dividers to resize panels</p>
              <p>✓ Language selector to switch languages</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {showHelp && helpContent}
      {fullscreen ? (
        <div className="fixed inset-0 z-40 bg-slate-100 p-2 dark:bg-slate-950">{panel}</div>
      ) : (
        <div className="h-full">{panel}</div>
      )}
    </>
  );
}

/**
 * Local-AI pane: explains the current error or reviews the solution (judge
 * mode) using the user's own Ollama daemon. Lists installed models from
 * /api/tags, remembers the chosen one, renders the streamed answer as
 * markdown. Replaces the Input/Output split while open.
 */
function AiPane({
  mode,
  language,
  code,
  output,
  problemTitle,
  problemStatement,
  onClose,
}: {
  mode: "explain" | "review";
  language: string;
  code: string;
  output: string;
  problemTitle?: string;
  problemStatement?: string;
  onClose: () => void;
}) {
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState<string>(storedModel);
  const [text, setText] = useState("");
  const [state, setState] = useState<
    { status: "loading" } | { status: "streaming" } | { status: "done" } | { status: "error"; message: string }
  >({ status: "loading" });
  // Ignore late chunks from a superseded request (e.g. after a model switch).
  const requestSeq = useRef(0);

  // Render markdown progressively as tokens stream in.
  const html = useMemo(
    () => (text ? DOMPurify.sanitize(marked.parse(text, { async: false })) : ""),
    [text],
  );

  const explain = async (m: string) => {
    const seq = ++requestSeq.current;
    setText("");
    setState({ status: "loading" });
    const onChunk = (t: string) => {
      if (requestSeq.current !== seq) return;
      setText(t);
      setState({ status: "streaming" });
    };
    try {
      if (mode === "review") {
        await reviewCode({ model: m, language, code, problemTitle, problemStatement }, onChunk);
      } else {
        await explainError({ model: m, language, code, output }, onChunk);
      }
      if (requestSeq.current === seq) setState({ status: "done" });
    } catch (e) {
      if (requestSeq.current === seq) setState({ status: "error", message: (e as Error).message });
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await listOllamaModels();
        if (cancelled) return;
        if (list.length === 0) {
          setState({ status: "error", message: "No models installed. Run e.g. `ollama pull llama3.2` first." });
          return;
        }
        setModels(list);
        const chosen = list.includes(storedModel()) ? storedModel() : list[0];
        setModel(chosen);
        setStoredModel(chosen);
        explain(chosen);
      } catch {
        if (!cancelled) {
          setState({
            status: "error",
            message:
              `Couldn't reach Ollama at ${ollamaUrl()}. Make sure it's running (\`ollama serve\`). ` +
              `If this app isn't on localhost, start Ollama with OLLAMA_ORIGINS set to this site's origin.`,
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 items-center gap-2 px-3 py-1.5 text-xs">
        <span className="font-semibold text-indigo-600 dark:text-indigo-400">
          {mode === "review" ? "✨ AI code review" : "✨ AI explanation"}
        </span>
        {models.length > 0 && (
          <select
            value={model}
            onChange={(e) => {
              setModel(e.target.value);
              setStoredModel(e.target.value);
              explain(e.target.value);
            }}
            className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 outline-none dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
            title="Ollama model"
          >
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        )}
        <span className="text-slate-400 text-[10px]">local · {ollamaUrl().replace(/^https?:\/\//, "")}</span>
        <button
          onClick={onClose}
          className="ml-auto rounded px-1.5 py-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300"
          title="Back to console"
        >
          ← Console
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto bg-white px-4 py-2 dark:bg-slate-900">
        {state.status === "loading" && (
          <div className="flex items-center gap-2 py-2 text-xs text-slate-500 dark:text-slate-400">
            <Spinner className="size-4" /> Asking {model || "Ollama"}…
          </div>
        )}
        {state.status === "error" && (
          <p className="py-2 text-xs leading-relaxed text-rose-600 dark:text-rose-400">{state.message}</p>
        )}
        {(state.status === "streaming" || state.status === "done") && (
          <div
            className="md-rich text-[13px] leading-relaxed text-slate-700 dark:text-slate-300"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        )}
        {state.status === "streaming" && (
          <span className="inline-block h-3 w-1.5 animate-pulse bg-indigo-400" />
        )}
      </div>
    </div>
  );
}

function ExpandIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function CompressIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
