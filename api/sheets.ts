import { withAuth, ensureMethod } from "./_lib/http";
import { getDb } from "./_lib/db";

// Sheets API.
//   GET    -> curated sheets + the caller's own sheets + subscribed community
//             sheets, each with the caller's done/total counts.
//   POST   -> create a sheet from the import format (see SheetImport.tsx):
//             { label, public?, sourceUrl?, problems: [{ title, unit?, chapter?,
//               difficulty?, leetcodeUrl?, youtubeUrl?, resourceUrl?, statement?, note? }] }
//   PATCH  -> { id, public } toggle visibility (owner only)
//   DELETE -> ?id= remove an owned sheet with its problems/progress/solutions

type SheetDoc = { _id: string; [k: string]: unknown };

const str = (v: unknown, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const DIFFS = new Map([
  ["easy", "Easy"],
  ["medium", "Medium"],
  ["hard", "Hard"],
]);

function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "sheet"
  );
}

const MAX_PROBLEMS = 3000;

export default withAuth(async ({ req, res, userId }) => {
  if (!ensureMethod(req, res, ["GET", "POST", "PATCH", "DELETE"])) return;
  const db = await getDb();
  const sheetsCol = db.collection<SheetDoc>("sheets");

  if (req.method === "GET") {
    const subs = await db.collection("sheetSubs").find({ userId }).toArray();
    const subIds = subs.map((s) => String(s.sheetId));
    const [sheets, dones] = await Promise.all([
      sheetsCol
        .find({
          $or: [{ ownerId: { $exists: false } }, { ownerId: userId }, { _id: { $in: subIds } }],
        })
        .sort({ order: 1, createdAt: 1 })
        .toArray(),
      db
        .collection("userProblems")
        .aggregate([
          { $match: { userId, done: true } },
          { $group: { _id: "$sheetId", done: { $sum: 1 } } },
        ])
        .toArray(),
    ]);

    let totalMap: Map<string, number> | null = null;
    if (sheets.some((s) => typeof s.total !== "number")) {
      const totals = await db
        .collection("problems")
        .aggregate([{ $group: { _id: "$sheetId", total: { $sum: 1 } } }])
        .toArray();
      totalMap = new Map(totals.map((t) => [String(t._id), t.total as number] as [string, number]));
    }
    const doneMap = new Map(dones.map((d) => [d._id, d.done as number]));

    res.json({
      sheets: sheets.map((s) => ({
        id: s._id,
        label: s.label,
        order: (s.order as number) ?? 0,
        total: typeof s.total === "number" ? s.total : (totalMap?.get(s._id) ?? 0),
        done: doneMap.get(s._id) ?? 0,
        sourceUrl: s.sourceUrl || "",
        custom: !!s.ownerId,
        mine: s.ownerId === userId,
        isPublic: !!s.public,
        subscribed: subIds.includes(s._id),
      })),
    });
    return;
  }

  if (req.method === "POST") {
    const body = (req.body ?? {}) as {
      label?: unknown;
      public?: unknown;
      sourceUrl?: unknown;
      problems?: unknown;
    };
    const label = str(body.label, 60);
    if (!label) {
      res.status(400).json({ error: "Missing sheet label" });
      return;
    }
    if (!Array.isArray(body.problems) || body.problems.length === 0) {
      res.status(400).json({ error: "problems must be a non-empty array" });
      return;
    }
    if (body.problems.length > MAX_PROBLEMS) {
      res.status(400).json({ error: `Too many problems (max ${MAX_PROBLEMS})` });
      return;
    }

    const rows = (body.problems as Record<string, unknown>[]).map((p, i) => ({
      title: str(p.title, 200),
      unit: str(p.unit, 120) || "General",
      chapter: str(p.chapter, 120) || "Problems",
      difficulty: DIFFS.get(str(p.difficulty, 20).toLowerCase()) || "",
      leetcodeUrl: str(p.leetcodeUrl, 500),
      youtubeUrl: str(p.youtubeUrl, 500),
      resourceUrl: str(p.resourceUrl, 500),
      statement: str(p.statement, 20000),
      note: str(p.note, 20000),
      order: i,
    }));
    const bad = rows.findIndex((r) => !r.title);
    if (bad >= 0) {
      res.status(400).json({ error: `problems[${bad}] is missing a title` });
      return;
    }

    const id = `u-${slugify(label)}-${Math.random().toString(36).slice(2, 7)}`;
    await sheetsCol.insertOne({
      _id: id,
      label,
      order: 1000, // user sheets list after the curated ones
      total: rows.length,
      sourceUrl: str(body.sourceUrl, 500),
      ownerId: userId,
      public: body.public === true,
      createdAt: new Date().toISOString(),
    });
    const ins = await db.collection("problems").insertMany(
      rows.map(({ note: _note, ...r }) => ({
        sheetId: id,
        ...r,
        ...(r.statement ? {} : { statement: undefined }),
      })),
    );
    // Imported notes belong to the creator (notes are per-user progress).
    const noteOps = rows
      .map((r, i) => ({ note: r.note, problemId: ins.insertedIds[i]?.toString() }))
      .filter((n) => n.note && n.problemId)
      .map((n) => ({
        updateOne: {
          filter: { userId, problemId: n.problemId },
          update: { $set: { userId, problemId: n.problemId, sheetId: id, note: n.note } },
          upsert: true,
        },
      }));
    if (noteOps.length) await db.collection("userProblems").bulkWrite(noteOps);

    res.json({ id });
    return;
  }

  if (req.method === "PATCH") {
    const body = (req.body ?? {}) as { id?: unknown; public?: unknown };
    const id = str(body.id, 80);
    const r = await sheetsCol.updateOne(
      { _id: id, ownerId: userId },
      { $set: { public: body.public === true } },
    );
    if (r.matchedCount === 0) {
      res.status(404).json({ error: "Sheet not found or not yours" });
      return;
    }
    res.json({ ok: true });
    return;
  }

  // DELETE
  const id = str(req.query.id, 80);
  const sheet = await sheetsCol.findOne({ _id: id });
  if (!sheet || sheet.ownerId !== userId) {
    res.status(404).json({ error: "Sheet not found or not yours" });
    return;
  }
  const probs = await db
    .collection("problems")
    .find({ sheetId: id }, { projection: { _id: 1 } })
    .toArray();
  const pids = probs.map((p) => p._id.toString());
  await Promise.all([
    db.collection("problems").deleteMany({ sheetId: id }),
    db.collection("userProblems").deleteMany({ sheetId: id }),
    db.collection("solutions").deleteMany({ problemId: { $in: pids } }),
    db.collection("sheetSubs").deleteMany({ sheetId: id }),
    sheetsCol.deleteOne({ _id: id }),
  ]);
  res.json({ ok: true });
});
