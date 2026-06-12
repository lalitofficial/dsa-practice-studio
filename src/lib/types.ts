export interface Sheet {
  id: string;
  label: string;
  order: number;
  total: number;
  done: number;
  sourceUrl?: string;
  /** true for user-created sheets (curated sheets have no owner) */
  custom?: boolean;
  /** the caller owns this sheet */
  mine?: boolean;
  isPublic?: boolean;
  /** the caller added this community sheet to their tracks */
  subscribed?: boolean;
}

export interface CommunitySheet {
  id: string;
  label: string;
  total: number;
  sourceUrl?: string;
  mine: boolean;
  subscribed: boolean;
}

/** The sheet import/export format (also produced by Export on a sheet). */
export interface SheetImportProblem {
  title: string;
  unit?: string;
  chapter?: string;
  difficulty?: string;
  leetcodeUrl?: string;
  youtubeUrl?: string;
  resourceUrl?: string;
  statement?: string;
  note?: string;
}
export interface SheetImportFile {
  label: string;
  public?: boolean;
  sourceUrl?: string;
  problems: SheetImportProblem[];
}

export interface Problem {
  id: string;
  sheetId: string;
  unit: string;
  chapter: string;
  title: string;
  leetcodeUrl: string;
  youtubeUrl: string;
  resourceUrl: string;
  difficulty: string;
  order: number;
  done: boolean;
  starred: boolean;
  note: string;
  noteDoc?: string;
  sketch?: string;
  statement?: string;
}

export interface SearchProblem {
  id: string;
  sheetId: string;
  sheetLabel: string;
  unit: string;
  chapter: string;
  title: string;
  difficulty: string;
  done: boolean;
  starred: boolean;
}

export interface RevisionItem {
  id: string;
  sheetId: string;
  unit: string;
  chapter: string;
  title: string;
  leetcodeUrl: string;
  difficulty: string;
  done: boolean;
  starred: boolean;
  note: string;
}

export type ProgressPatch = {
  done?: boolean;
  starred?: boolean;
  note?: string;
  noteDoc?: string;
  sketch?: string;
};

export type Language = "python" | "cpp" | "java" | "javascript";

export interface LeetCodeStatement {
  title: string;
  difficulty: string;
  content: string;
  tags: string[];
  premium: boolean;
}
