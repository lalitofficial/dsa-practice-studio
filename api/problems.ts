import { withAuth, ensureMethod } from "./_lib/http";
import { getDb } from "./_lib/db";

// GET /api/problems?sheet=<id> -> curated problems for the sheet merged with
// the caller's progress (done / starred / note).
export default withAuth(async ({ req, res, userId }) => {
  if (!ensureMethod(req, res, ["GET"])) return;
  const sheet = String(req.query.sheet || "");
  if (!sheet) {
    res.status(400).json({ error: "Missing ?sheet" });
    return;
  }
  const db = await getDb();

  const [sheetDoc, problems, userProblems] = await Promise.all([
    db.collection("sheets").findOne({ _id: sheet as never }),
    db.collection("problems").find({ sheetId: sheet }).sort({ order: 1 }).toArray(),
    db.collection("userProblems").find({ userId, sheetId: sheet }).toArray(),
  ]);
  // Custom sheets are readable by their owner or, when public, by everyone.
  if (sheetDoc?.ownerId && sheetDoc.ownerId !== userId && !sheetDoc.public) {
    res.status(403).json({ error: "This sheet is private" });
    return;
  }

  const up = new Map(userProblems.map((u) => [u.problemId, u]));

  res.json({
    problems: problems.map((p) => {
      const u = up.get(p._id.toString());
      return {
        id: p._id.toString(),
        sheetId: p.sheetId,
        unit: p.unit,
        chapter: p.chapter,
        title: p.title,
        leetcodeUrl: p.leetcodeUrl || "",
        youtubeUrl: p.youtubeUrl || "",
        resourceUrl: p.resourceUrl || "",
        difficulty: p.difficulty || "",
        order: p.order ?? 0,
        done: !!u?.done,
        starred: !!u?.starred,
        note: u?.note || "",
      };
    }),
  });
});
