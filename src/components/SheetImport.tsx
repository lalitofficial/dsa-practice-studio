import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useCreateSheet } from "../lib/api";
import type { SheetImportFile } from "../lib/types";
import { Spinner } from "./ui";

const SAMPLE: SheetImportFile = {
  label: "My Graph Sheet",
  public: false,
  problems: [
    {
      title: "Number of Islands",
      unit: "Graphs",
      chapter: "BFS / DFS",
      difficulty: "Medium",
      leetcodeUrl: "https://leetcode.com/problems/number-of-islands/",
      note: "Optional personal note — imported as your note.",
    },
    { title: "Course Schedule", unit: "Graphs", chapter: "Topological sort", difficulty: "Medium" },
  ],
};

/** Parses + validates the import format; returns problems count or an error. */
function validate(text: string): { file?: SheetImportFile; error?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { error: "Not valid JSON" };
  }
  const f = parsed as SheetImportFile;
  if (!f || typeof f !== "object") return { error: "Expected a JSON object" };
  if (!f.label || typeof f.label !== "string") return { error: 'Missing "label" (sheet name)' };
  if (!Array.isArray(f.problems) || f.problems.length === 0)
    return { error: '"problems" must be a non-empty array' };
  const bad = f.problems.findIndex((p) => !p || typeof p.title !== "string" || !p.title.trim());
  if (bad >= 0) return { error: `problems[${bad}] is missing a "title"` };
  return { file: f };
}

export function SheetImportModal({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const create = useCreateSheet();
  const [text, setText] = useState("");
  const [makePublic, setMakePublic] = useState(false);
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo(() => (text.trim() ? validate(text) : {}), [text]);

  const onFile = async (f: File | undefined) => {
    if (f) setText(await f.text());
  };

  const submit = () => {
    if (!parsed.file) return;
    create.mutate(
      { ...parsed.file, public: makePublic },
      { onSuccess: (d) => { onClose(); navigate(`/sheet/${d.id}`); } },
    );
  };

  const copySample = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(SAMPLE, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-[8vh]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Import a sheet"
    >
      <div
        className="flex max-h-[84vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3 dark:border-slate-800">
          <h2 className="text-base font-semibold">New sheet</h2>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Paste (or upload) a JSON file with your problems. Same format as a sheet&apos;s{" "}
            <span className="font-medium">Export</span> — so anyone&apos;s exported sheet imports here.
          </p>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              onClick={copySample}
              className="rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              {copied ? "Copied!" : "Copy sample JSON"}
            </button>
            <button
              onClick={() => fileRef.current?.click()}
              className="rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              Upload .json file…
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => onFile(e.target.files?.[0])}
            />
            <span className="text-slate-400">
              Required: <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">label</code>,{" "}
              <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">problems[].title</code> — everything
              else optional
            </span>
          </div>

          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={'{\n  "label": "My Sheet",\n  "problems": [{ "title": "Two Sum", "difficulty": "Easy" }]\n}'}
            spellCheck={false}
            aria-label="Sheet JSON"
            className="h-56 w-full resize-y rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs outline-none focus:border-indigo-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          />

          {text.trim() && (
            <p
              className={`text-xs font-medium ${
                parsed.error ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"
              }`}
              role="status"
            >
              {parsed.error
                ? `✕ ${parsed.error}`
                : `✓ "${parsed.file!.label}" — ${parsed.file!.problems.length} problems ready to import`}
            </p>
          )}

          <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
            <input
              type="checkbox"
              checked={makePublic}
              onChange={(e) => setMakePublic(e.target.checked)}
              className="size-4 accent-indigo-500"
            />
            Share publicly — anyone can find this sheet in Community and add it to their tracks
          </label>

          {create.isError && (
            <p className="text-xs text-rose-600 dark:text-rose-400">
              {(create.error as Error)?.message || "Import failed"}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-800">
          <button
            onClick={onClose}
            className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={!parsed.file || create.isPending}
            className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {create.isPending && <Spinner className="size-3.5 border-white/40 border-t-white" />}
            Create sheet
          </button>
        </div>
      </div>
    </div>
  );
}
