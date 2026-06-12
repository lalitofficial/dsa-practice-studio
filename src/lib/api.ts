import { useCallback } from "react";
import { useAuth } from "@clerk/react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import type {
  CommunitySheet,
  LeetCodeStatement,
  Problem,
  ProgressPatch,
  RevisionItem,
  SearchProblem,
  Sheet,
  SheetImportFile,
} from "./types";

export class ApiError extends Error {
  status: number;
  detail?: string;
  constructor(status: number, message: string, detail?: string) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

/** Returns an authed fetch helper that attaches the Clerk session token. */
export function useAuthedFetch() {
  const { getToken } = useAuth();
  return useCallback(
    async <T>(path: string, init?: RequestInit): Promise<T> => {
      const token = await getToken();
      const res = await fetch(path, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(init?.headers || {}),
        },
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string; detail?: string };
        throw new ApiError(res.status, body.error || `Request failed (${res.status})`, body.detail);
      }
      return (await res.json()) as T;
    },
    [getToken],
  );
}

// ---- Queries ----

export function useSheets() {
  const fetcher = useAuthedFetch();
  return useQuery({
    queryKey: ["sheets"],
    queryFn: () => fetcher<{ sheets: Sheet[] }>("/api/sheets"),
    select: (d) => d.sheets,
    staleTime: 5 * 60_000,
  });
}

export function useProblems(sheetId: string | undefined) {
  const fetcher = useAuthedFetch();
  return useQuery({
    queryKey: ["problems", sheetId],
    queryFn: () =>
      fetcher<{ problems: Problem[] }>(`/api/problems?sheet=${encodeURIComponent(sheetId!)}`),
    select: (d) => d.problems,
    enabled: !!sheetId,
    staleTime: 5 * 60_000,
  });
}

export function useAllProblems(enabled = true) {
  const fetcher = useAuthedFetch();
  return useQuery({
    queryKey: ["all-problems"],
    queryFn: () => fetcher<{ problems: SearchProblem[] }>("/api/all-problems"),
    select: (d) => d.problems,
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useProblem(problemId: string | undefined) {
  const fetcher = useAuthedFetch();
  return useQuery({
    queryKey: ["problem", problemId],
    queryFn: () => fetcher<{ problem: Problem }>(`/api/problem/${problemId}`),
    select: (d) => d.problem,
    enabled: !!problemId,
    staleTime: 5 * 60_000,
  });
}

export function useRevision() {
  const fetcher = useAuthedFetch();
  return useQuery({
    queryKey: ["revision"],
    queryFn: () => fetcher<{ items: RevisionItem[] }>("/api/revision"),
    select: (d) => d.items,
  });
}

export function useLeetCodeStatement(slug: string | undefined) {
  const fetcher = useAuthedFetch();
  return useQuery({
    queryKey: ["leetcode", slug],
    queryFn: () => fetcher<LeetCodeStatement>(`/api/leetcode/${slug}`),
    enabled: !!slug,
    staleTime: Infinity,
    retry: 0,
  });
}

export interface RunResult {
  compileOutput: string;
  stdout: string;
  stderr: string;
  output: string;
  code: number | null;
  signal: string | null;
}

export function useRunCode() {
  const fetcher = useAuthedFetch();
  return useMutation({
    mutationFn: async (vars: { language: string; code: string; stdin: string }) => {
      // Fast path: run straight from the browser (Godbolt/Wandbox send CORS
      // headers) — skips the Clerk token fetch and the serverless hop.
      const { runDirect } = await import("./runner");
      try {
        return await runDirect(vars.language, vars.code, vars.stdin);
      } catch {
        // Fallback: server route, which retries across both services.
        return fetcher<RunResult>("/api/run", { method: "POST", body: JSON.stringify(vars) });
      }
    },
  });
}

export function useReader(url: string | undefined, enabled: boolean) {
  const fetcher = useAuthedFetch();
  return useQuery({
    queryKey: ["reader", url],
    queryFn: () =>
      fetcher<{ title: string; statementHtml: string; solutionHtml: string; source: string }>(
        `/api/reader?url=${encodeURIComponent(url!)}`,
      ),
    enabled: enabled && !!url,
    staleTime: Infinity,
    retry: 0,
  });
}

export function useSolutions(problemId: string | undefined) {
  const fetcher = useAuthedFetch();
  return useQuery({
    queryKey: ["solutions", problemId],
    queryFn: () =>
      fetcher<{ solutions: Record<string, string> }>(`/api/solutions/${problemId}`),
    select: (d) => d.solutions,
    enabled: !!problemId,
  });
}

export function useCommunitySheets(enabled = true) {
  const fetcher = useAuthedFetch();
  return useQuery({
    queryKey: ["community"],
    queryFn: () => fetcher<{ sheets: CommunitySheet[] }>("/api/community"),
    select: (d) => d.sheets,
    enabled,
    staleTime: 60_000,
  });
}

// ---- Mutations ----

export function useCreateSheet() {
  const fetcher = useAuthedFetch();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: SheetImportFile) =>
      fetcher<{ id: string }>("/api/sheets", { method: "POST", body: JSON.stringify(file) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sheets"] });
      qc.invalidateQueries({ queryKey: ["community"] });
      qc.invalidateQueries({ queryKey: ["all-problems"] });
    },
  });
}

export function useSetSheetPublic() {
  const fetcher = useAuthedFetch();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; public: boolean }) =>
      fetcher("/api/sheets", { method: "PATCH", body: JSON.stringify(vars) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sheets"] });
      qc.invalidateQueries({ queryKey: ["community"] });
    },
  });
}

export function useDeleteSheet() {
  const fetcher = useAuthedFetch();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      fetcher(`/api/sheets?id=${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sheets"] });
      qc.invalidateQueries({ queryKey: ["community"] });
      qc.invalidateQueries({ queryKey: ["all-problems"] });
    },
  });
}

export function useSubscribeSheet() {
  const fetcher = useAuthedFetch();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { sheetId: string; action: "subscribe" | "unsubscribe" }) =>
      fetcher("/api/community", { method: "POST", body: JSON.stringify(vars) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sheets"] });
      qc.invalidateQueries({ queryKey: ["community"] });
    },
  });
}

interface ProgressVars {
  problemId: string;
  sheetId: string;
  patch: ProgressPatch;
}

function patchProblemCaches(
  qc: QueryClient,
  problemId: string,
  sheetId: string,
  patch: ProgressPatch,
) {
  qc.setQueryData<{ problems: Problem[] }>(["problems", sheetId], (old) =>
    old
      ? { problems: old.problems.map((p) => (p.id === problemId ? { ...p, ...patch } : p)) }
      : old,
  );
  qc.setQueryData<{ problem: Problem }>(["problem", problemId], (old) =>
    old ? { problem: { ...old.problem, ...patch } } : old,
  );
}

export function useUpdateProgress() {
  const fetcher = useAuthedFetch();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ problemId, patch }: ProgressVars) =>
      fetcher(`/api/progress/${problemId}`, {
        method: "POST",
        body: JSON.stringify(patch),
      }),
    onMutate: async ({ problemId, sheetId, patch }) => {
      await qc.cancelQueries({ queryKey: ["problems", sheetId] });
      await qc.cancelQueries({ queryKey: ["problem", problemId] });
      const prevList = qc.getQueryData(["problems", sheetId]);
      const prevOne = qc.getQueryData(["problem", problemId]);
      patchProblemCaches(qc, problemId, sheetId, patch);
      return { prevList, prevOne, sheetId, problemId };
    },
    onError: (_err, _vars, ctx) => {
      if (!ctx) return;
      qc.setQueryData(["problems", ctx.sheetId], ctx.prevList);
      qc.setQueryData(["problem", ctx.problemId], ctx.prevOne);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["sheets"] });
      qc.invalidateQueries({ queryKey: ["revision"] });
    },
  });
}

interface SaveSolutionVars {
  problemId: string;
  language: string;
  code: string;
}

export function useSaveSolution() {
  const fetcher = useAuthedFetch();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ problemId, language, code }: SaveSolutionVars) =>
      fetcher(`/api/solutions/${problemId}`, {
        method: "PUT",
        body: JSON.stringify({ language, code }),
      }),
    onSuccess: (_data, { problemId, language, code }) => {
      qc.setQueryData<{ solutions: Record<string, string> }>(
        ["solutions", problemId],
        (old) => ({ solutions: { ...(old?.solutions || {}), [language]: code } }),
      );
    },
  });
}
