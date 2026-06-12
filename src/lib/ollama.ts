// Local Ollama integration: the browser talks straight to the user's own
// Ollama daemon (default http://localhost:11434) — no server cost, fits the
// $0 hosting constraint. Used to explain compiler/runtime errors.
//
// Note for deployed (https) usage: Ollama must allow this origin —
//   OLLAMA_ORIGINS=https://your.domain ollama serve

const URL_KEY = "dsa-ollama-url";
const MODEL_KEY = "dsa-ollama-model";

export function ollamaUrl(): string {
  return (localStorage.getItem(URL_KEY) || "http://localhost:11434").replace(/\/+$/, "");
}
export function setOllamaUrl(url: string) {
  localStorage.setItem(URL_KEY, url);
}
export function storedModel(): string {
  return localStorage.getItem(MODEL_KEY) || "";
}
export function setStoredModel(model: string) {
  localStorage.setItem(MODEL_KEY, model);
}

export async function listOllamaModels(): Promise<string[]> {
  const r = await fetch(`${ollamaUrl()}/api/tags`, { signal: AbortSignal.timeout(4000) });
  if (!r.ok) throw new Error(`Ollama responded ${r.status}`);
  const d = (await r.json()) as { models?: { name: string }[] };
  return (d.models ?? []).map((m) => m.name);
}

/**
 * Loads the model into memory ahead of time (fire-and-forget). Called as soon
 * as a run fails so the model is warm by the time the user clicks Explain —
 * loading a 7B model can take several seconds, generation can't start before.
 */
export function warmOllama() {
  const model = storedModel();
  if (!model) return;
  fetch(`${ollamaUrl()}/api/generate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model, keep_alive: "30m" }),
  }).catch(() => {
    /* warm-up is best-effort */
  });
}

interface ChatMessage {
  role: "system" | "user";
  content: string;
}

/** Streams an explanation of a failed run. Returns the full text. */
export function explainError(
  opts: { model: string; language: string; code: string; output: string },
  onText?: (text: string) => void,
): Promise<string> {
  return streamChat(
    opts.model,
    [
      {
        role: "system",
        content:
          "You are a concise programming tutor inside a DSA practice app. " +
          "Explain the compiler or runtime error in plain language: what went wrong, " +
          "which line, and the minimal fix. Answer in short markdown (a few bullets). " +
          "Do not rewrite the whole solution.",
      },
      {
        role: "user",
        content:
          `Language: ${opts.language}\n\n` +
          `My code:\n\`\`\`${opts.language}\n${opts.code.slice(0, 6000)}\n\`\`\`\n\n` +
          `The run failed with:\n\`\`\`\n${opts.output.slice(0, 3000)}\n\`\`\`\n\n` +
          `Explain the error and how to fix it.`,
      },
    ],
    onText,
  );
}

/** Streams an AI judge review of the current solution. Returns the full text. */
export function reviewCode(
  opts: { model: string; language: string; code: string; problemTitle?: string; problemStatement?: string },
  onText?: (text: string) => void,
): Promise<string> {
  const context = [
    opts.problemTitle && `Problem: ${opts.problemTitle}`,
    opts.problemStatement && `Statement (excerpt):\n${opts.problemStatement.slice(0, 2500)}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return streamChat(
    opts.model,
    [
      {
        role: "system",
        content:
          "You are a strict but encouraging DSA judge inside a practice app. " +
          "Review the user's solution in short markdown with these sections: " +
          "**Verdict** (looks correct / has bugs / incomplete, one line), " +
          "**Complexity** (time & space, one line), " +
          "**Issues** (bullets; edge cases or bugs, if any), " +
          "**Hint** (one nudge to improve — do NOT write the full corrected solution).",
      },
      {
        role: "user",
        content:
          (context ? context + "\n\n" : "") +
          `My ${opts.language} solution:\n\`\`\`${opts.language}\n${opts.code.slice(0, 6000)}\n\`\`\`\n\n` +
          `Judge it.`,
      },
    ],
    onText,
  );
}

async function streamChat(model: string, messages: ChatMessage[], onText?: (text: string) => void): Promise<string> {
  const r = await fetch(`${ollamaUrl()}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal: AbortSignal.timeout(180_000),
    body: JSON.stringify({
      model,
      stream: true,
      keep_alive: "30m",
      // Short, focused answers generate much faster on local hardware.
      options: { num_predict: 400, temperature: 0.3, num_ctx: 4096 },
      messages,
    }),
  });
  if (!r.ok || !r.body) throw new Error(`Ollama responded ${r.status}: ${(await r.text()).slice(0, 150)}`);

  // Ollama streams newline-delimited JSON objects.
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      try {
        const d = JSON.parse(line) as { message?: { content?: string }; error?: string };
        if (d.error) throw new Error(d.error);
        if (d.message?.content) {
          full += d.message.content;
          onText?.(full);
        }
      } catch (e) {
        if ((e as Error).message && !(e instanceof SyntaxError)) throw e;
        /* ignore partial JSON */
      }
    }
  }
  return full || "(empty response)";
}
