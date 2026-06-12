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

export async function explainError(opts: {
  model: string;
  language: string;
  code: string;
  output: string;
}): Promise<string> {
  const r = await fetch(`${ollamaUrl()}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal: AbortSignal.timeout(120_000),
    body: JSON.stringify({
      model: opts.model,
      stream: false,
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
  if (!r.ok) throw new Error(`Ollama responded ${r.status}: ${(await r.text()).slice(0, 150)}`);
  const d = (await r.json()) as { message?: { content?: string } };
  return d.message?.content || "(empty response)";
}
