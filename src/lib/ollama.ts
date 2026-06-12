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

/**
 * Streams the explanation; `onText` receives the accumulated text after each
 * chunk so the UI can render tokens as they arrive. Returns the full text.
 */
export async function explainError(
  opts: {
    model: string;
    language: string;
    code: string;
    output: string;
  },
  onText?: (text: string) => void,
): Promise<string> {
  const r = await fetch(`${ollamaUrl()}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal: AbortSignal.timeout(180_000),
    body: JSON.stringify({
      model: opts.model,
      stream: true,
      keep_alive: "30m",
      // Short, focused answers generate much faster on local hardware.
      options: { num_predict: 400, temperature: 0.3, num_ctx: 4096 },
      messages: [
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
