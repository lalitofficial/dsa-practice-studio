import { withAuth, ensureMethod } from "./_lib/http";

// POST /api/run -> compile & run code via free public services (no API keys).
// Body: { language: "python"|"cpp"|"java"|"javascript", code, stdin }
// Primary runner: Godbolt / Compiler Explorer (fast: C++ round-trip ~2s).
// Fallback: Wandbox. JavaScript prefers Wandbox (real Node.js) over Godbolt (v8/d8).
// Returns { compileOutput, stdout, stderr, output, code, signal }.

interface RunResult {
  compileOutput: string;
  stdout: string;
  stderr: string;
  output: string;
  code: number | null;
  signal: string | null;
}

type Runner = (code: string, stdin: string) => Promise<RunResult>;

// Strip ANSI escape sequences (colors, erase-line) from tool output — some
// runners colorize unconditionally and the console renders them as garbage.
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-?]*[ -/]*[@-~]/g;
function stripAnsi(r: RunResult): RunResult {
  return {
    ...r,
    compileOutput: r.compileOutput.replace(ANSI, ""),
    stdout: r.stdout.replace(ANSI, ""),
    stderr: r.stderr.replace(ANSI, ""),
    output: r.output.replace(ANSI, ""),
  };
}

// ---- Godbolt (compiler-explorer.com) ----

const GODBOLT = "https://godbolt.org/api";

// Pinned IDs; Godbolt keeps old compilers around indefinitely.
// -fdiagnostics-color=never: Godbolt forces color=always, which fills the
// console with ANSI escape garbage; later flags win so this overrides it.
const GODBOLT_COMPILER: Record<string, { id: string; lang: string; args: string }> = {
  cpp: { id: "g132", lang: "c++", args: "-O0 -std=gnu++17 -fdiagnostics-color=never" }, // -O0 = much faster compile
  python: { id: "python313", lang: "python", args: "" },
  java: { id: "java2501", lang: "java", args: "" },
  javascript: { id: "v8trunk", lang: "javascript", args: "" },
};

interface GodboltLines {
  text: string;
}
const joinLines = (a?: GodboltLines[]) => (a ?? []).map((x) => x.text).join("\n");

function godboltRunner(language: string): Runner {
  const c = GODBOLT_COMPILER[language];
  return async (code, stdin) => {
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
    if (!resp.ok) throw new Error(`Godbolt ${resp.status}: ${(await resp.text()).slice(0, 150)}`);
    const d = (await resp.json()) as {
      code: number | null;
      didExecute?: boolean;
      timedOut?: boolean;
      stdout?: GodboltLines[];
      stderr?: GodboltLines[];
      buildResult?: { code: number | null; stderr?: GodboltLines[] };
    };
    // Compile failed -> surface compiler diagnostics, nothing executed.
    if (d.didExecute === false) {
      return {
        compileOutput: joinLines(d.buildResult?.stderr) || joinLines(d.stderr) || "Compilation failed",
        stdout: "",
        stderr: "",
        output: "",
        code: d.buildResult?.code ?? d.code ?? 1,
        signal: null,
      };
    }
    return {
      compileOutput: joinLines(d.buildResult?.stderr),
      stdout: joinLines(d.stdout),
      stderr: d.timedOut ? `${joinLines(d.stderr)}\n(time limit exceeded)`.trim() : joinLines(d.stderr),
      output: "",
      code: d.code ?? null,
      signal: d.timedOut ? "TIMEOUT" : null,
    };
  };
}

// ---- Wandbox ----

const WANDBOX = "https://wandbox.org/api";

const WANDBOX_PATTERNS: Record<string, RegExp> = {
  cpp: /^gcc-\d+\.\d+\.\d+$/, // bare gcc = C++ (the "-c" suffix is the C compiler)
  python: /^cpython-3\./,
  java: /^openjdk-/,
  javascript: /^nodejs-/,
};

let wandboxCompilers: string[] | null = null; // cached across warm invocations

function wandboxRunner(language: string): Runner {
  return async (code, stdin) => {
    const pat = WANDBOX_PATTERNS[language];
    if (!wandboxCompilers) {
      const r = await fetch(`${WANDBOX}/list.json`, { signal: AbortSignal.timeout(5000) });
      if (!r.ok) throw new Error(`Wandbox list ${r.status}`);
      wandboxCompilers = ((await r.json()) as { name: string }[]).map((c) => c.name);
    }
    const compiler = wandboxCompilers.find((n) => pat.test(n));
    if (!compiler) throw new Error("No Wandbox compiler for " + language);

    const payload: Record<string, unknown> = { compiler, code, stdin, save: false };
    if (language === "cpp") payload["compiler-option-raw"] = "-std=gnu++17\n-O0";

    const resp = await fetch(`${WANDBOX}/compile.json`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify(payload),
    });
    if (!resp.ok) throw new Error(`Wandbox ${resp.status}: ${(await resp.text()).slice(0, 150)}`);
    const d = (await resp.json()) as {
      status?: string;
      signal?: string;
      compiler_error?: string;
      program_output?: string;
      program_error?: string;
      program_message?: string;
    };
    return {
      compileOutput: d.compiler_error || "",
      stdout: d.program_output || "",
      stderr: d.program_error || "",
      output: d.program_message || "",
      code: d.status != null ? Number(d.status) : null,
      signal: d.signal || null,
    };
  };
}

// Runner preference per language. JS prefers Wandbox because it is real Node.js
// (Godbolt's v8/d8 lacks Node APIs); everything else prefers the faster Godbolt.
function runnersFor(language: string): Runner[] {
  if (language === "javascript") return [wandboxRunner(language), godboltRunner(language)];
  return [godboltRunner(language), wandboxRunner(language)];
}

export default withAuth(async ({ req, res }) => {
  if (!ensureMethod(req, res, ["POST"])) return;
  const body = (req.body ?? {}) as { language?: string; code?: string; stdin?: string };
  const language = body.language || "";
  if (!(language in GODBOLT_COMPILER)) {
    res.status(400).json({ error: "Unsupported language" });
    return;
  }
  let code = typeof body.code === "string" ? body.code : "";
  const stdin = typeof body.stdin === "string" ? body.stdin : "";
  if (!code.trim()) {
    res.status(400).json({ error: "Nothing to run" });
    return;
  }
  // Single-file judges name the file example.java/prog.java, so a public
  // top-level class can't compile. Dropping `public` is semantics-neutral here.
  if (language === "java") code = code.replace(/\bpublic\s+(class\s+Main\b)/, "$1");

  const errors: string[] = [];
  for (const run of runnersFor(language)) {
    try {
      res.json(stripAnsi(await run(code, stdin)));
      return;
    } catch (err) {
      errors.push(String((err as Error)?.message).slice(0, 140));
    }
  }
  res.status(502).json({
    error: "Execution services are unavailable right now — try again in a minute",
    detail: errors.join(" | ").slice(0, 300),
  });
});
