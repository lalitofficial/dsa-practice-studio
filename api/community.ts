import { withAuth, ensureMethod } from "./_lib/http";
import { getDb } from "./_lib/db";

// Community hub.
//   GET  -> all public user sheets (browseable by everyone)
//   POST -> { sheetId, action: "subscribe" | "unsubscribe" } add/remove a
//           public sheet from the caller's tracks. Progress stays per-user,
//           so many people can practice the same shared sheet.
export default withAuth(async ({ req, res, userId }) => {
  if (!ensureMethod(req, res, ["GET", "POST"])) return;
  const db = await getDb();

  if (req.method === "GET") {
    const [sheets, subs] = await Promise.all([
      db.collection("sheets").find({ public: true }).sort({ createdAt: -1 }).limit(200).toArray(),
      db.collection("sheetSubs").find({ userId }).toArray(),
    ]);
    const subIds = new Set(subs.map((s) => String(s.sheetId)));
    res.json({
      sheets: sheets.map((s) => ({
        id: s._id,
        label: s.label,
        total: typeof s.total === "number" ? s.total : 0,
        sourceUrl: s.sourceUrl || "",
        mine: s.ownerId === userId,
        subscribed: subIds.has(String(s._id)),
      })),
    });
    return;
  }

  const body = (req.body ?? {}) as { sheetId?: unknown; action?: unknown };
  const sheetId = typeof body.sheetId === "string" ? body.sheetId.slice(0, 80) : "";
  const action = body.action === "unsubscribe" ? "unsubscribe" : "subscribe";
  const sheet = await db.collection("sheets").findOne({ _id: sheetId as never });
  if (!sheet || !sheet.public) {
    res.status(404).json({ error: "Public sheet not found" });
    return;
  }
  if (action === "subscribe") {
    await db
      .collection("sheetSubs")
      .updateOne({ userId, sheetId }, { $set: { userId, sheetId } }, { upsert: true });
  } else {
    await db.collection("sheetSubs").deleteOne({ userId, sheetId });
  }
  res.json({ ok: true });
});
