import { Router } from "express";
import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { requireAuth, requireAdmin } from "../../middlewares/auth.js";
import { fail } from "../../middlewares/error.js";

export const adminRouter = Router();
adminRouter.use(requireAuth, requireAdmin);

adminRouter.get("/sellers", async (_req, res) => {
  const data = await getDB()
    .collection("users")
    .find({ role: "seller" }, { projection: { name: 1, email: 1, sellerStatus: 1 } })
    .toArray();
  res.json({ success: true, data });
});

adminRouter.patch("/sellers/:id", async (req, res) => {
  const id = String(req.params.id);
  const status = String(req.body?.status);
  if (!ObjectId.isValid(id) || !["approved", "rejected"].includes(status)) return fail(res, 400, "Invalid data");
  const userId = new ObjectId(id);
  const result = await getDB()
    .collection("users")
    .updateOne({ _id: userId, role: "seller" }, { $set: { sellerStatus: status, updatedAt: new Date() } });
  if (!result.matchedCount) return fail(res, 404, "Seller not found");
  await getDB().collection("sellerApplications").updateMany(
    { userId, status: "pending" },
    { $set: { status, reviewedBy: res.locals.user._id, reviewedAt: new Date() } },
  );
  await getDB().collection("notifications").insertOne({
    userId,
    message: `Your seller application was ${status}`,
    isRead: false,
    createdAt: new Date(),
  });
  res.json({ success: true });
});