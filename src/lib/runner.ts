// Direct-from-browser code execution. Both Godbolt and Wandbox send
// `Access-Control-Allow-Origin: *`, so the fast path skips our serverless
// function entirely (no Clerk token fetch, no extra network hop, no cold
// start). /api/run stays as the fallback — it retries across both services.
import type { RunResult } from "./api";

const GODBOLT = "https://godbolt.org/api";

// Mirrors api/run.ts. Pinned IDs; Godbolt keeps old compilers indefinitely.
const GODBOLT_COMPILER: Record<string, { id: string; lang: string; args: string }> = {
  cpp: { id: "g132", lang: "c++", args: "-O0 -std=gnu++17 -fdiagnostics-color=never" },
  python: { id: "python313", lang: "python", args: "" },
  java: { id: "java2501", lang: "java", args: "" },
};

// Real Node.js (Godbolt only has v8/d8, which lacks Node APIs). Verified pin.
const WANDBOX_NODE = "nodejs-20.17.0";

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-?]*[ -/]*[@-~]/g;
const clean = (s: string) => s.replace(ANSI, "");

interface GodboltLines {
  text: string;
}
const joinLines = (a?: GodboltLines[]) => (a ?? []).map((x) => x.text).join("\n");

async function runOnGodbolt(language: string, code: string, stdin: string): Promise<RunResult> {
  const c = GODBOLT_COMPILER[language];
  const resp = await fetch(`${GODBOLT}/compiler/${c.id}/compile`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    signal: AbortSignal.timeout(20000),
    body: JSON.stringify({
      source: code,
      lang: c.lang,
      options: {
        userArguments: c.args,
        executeParameters: { args: [], stdin },
        compilerOptions: { executorRequest: true },
        filters: { execute: true },
      },
      allowStoreCodeDebug: false,
    }),
  });
  if (!resp.ok) throw new Error(`Godbolt ${resp.status}`);
  const d = (await resp.json()) as {
    code: number | null;
    didExecute?: boolean;
    timedOut?: boolean;
    stdout?: GodboltLines[];
    stderr?: GodboltLines[];
    buildResult?: { code: number | null; stderr?: GodboltLines[] };
  };
  if (d.didExecute === false) {
    return {
      compileOutput: clean(joinLines(d.buildResult?.stderr) || joinLines(d.stderr) || "Compilation failed"),
      stdout: "",
      stderr: "",
      output: "",
      code: d.buildResult?.code ?? d.code ?? 1,
      signal: null,
    };
  }
  return {
    compileOutput: clean(joinLines(d.buildResult?.stderr)),
    stdout: clean(joinLines(d.stdout)),
    stderr: clean(d.timedOut ? `${joinLines(d.stderr)}\n(time limit exceeded)`.trim() : joinLines(d.stderr)),
    output: "",
    code: d.code ?? null,
    signal: d.timedOut ? "TIMEOUT" : null,
  };
}

async function runOnWandboxNode(code: string, stdin: string): Promise<RunResult> {
  const resp = await fetch("https://wandbox.org/api/compile.json", {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({ compiler: WANDBOX_NODE, code, stdin, save: false }),
  });
  if (!resp.ok) throw new Error(`Wandbox ${resp.status}`);
  const d = (await resp.json()) as {
    status?: string;
    signal?: string;
    compiler_error?: string;
    program_output?: string;
    program_error?: string;
    program_message?: string;
  };
  // Wandbox reports "Unknown compiler" style errors with HTTP 200.
  if (d.status == null && !d.program_output && !d.compiler_error) throw new Error("Wandbox rejected the request");
  return {
    compileOutput: clean(d.compiler_error || ""),
    stdout: clean(d.program_output || ""),
    stderr: clean(d.program_error || ""),
    output: clean(d.program_message || ""),
    code: d.status != null ? Number(d.status) : null,
    signal: d.signal || null,
  };
}

/** Runs code directly from the browser. Throws if the preferred service fails. */
export async function runDirect(language: string, code: string, stdin: string): Promise<RunResult> {
  if (language === "javascript") return runOnWandboxNode(code, stdin);
  if (!(language in GODBOLT_COMPILER)) throw new Error("Unsupported language");
  // Single-file judges name the file example.java; `public class Main` can't compile.
  const src = language === "java" ? code.replace(/\bpublic\s+(class\s+Main\b)/, "$1") : code;
  return runOnGodbolt(language, src, stdin);
}
