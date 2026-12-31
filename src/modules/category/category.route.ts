import { Router } from "express";
import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { requireAuth, requireAdmin } from "../../middlewares/auth.js";
import { fail } from "../../middlewares/error.js";

export const categoryRouter = Router();
const categories = () => getDB().collection("categories");

function readBody(body: any) {
  const name = String(body?.name ?? "").trim();
  const description = String(body?.description ?? "").trim();
  const image = String(body?.image ?? "").trim();
  if (!name || !description || !image) return null;
  return { name, description, image, isActive: body.isActive !== false };
}

categoryRouter.get("/", async (_req, res) => {
  const data = await categories().find({ isActive: true }).sort({ name: 1 }).toArray();
  res.json({ success: true, data });
});

categoryRouter.post("/", requireAuth, requireAdmin, async (req, res) => {
  const category = readBody(req.body);
  if (!category) return fail(res, 400, "Name, description and image are required");
  const result = await categories().insertOne({ ...category, createdAt: new Date() });
  res.status(201).json({ success: true, id: result.insertedId });
});

categoryRouter.patch("/:id", requireAuth, requireAdmin, async (req, res) => {
  const id = String(req.params.id);
  const category = readBody(req.body);
  if (!ObjectId.isValid(id) || !category) return fail(res, 400, "Invalid data");
  const result = await categories().updateOne({ _id: new ObjectId(id) }, { $set: category });
  if (!result.matchedCount) return fail(res, 404, "Category not found");
  res.json({ success: true });
});

categoryRouter.delete("/:id", requireAuth, requireAdmin, async (req, res) => {
  const id = String(req.params.id);
  if (!ObjectId.isValid(id)) return fail(res, 400, "Invalid id");
  const used = await getDB().collection("listings").countDocuments({ categoryId: new ObjectId(id) });
  if (used) return fail(res, 409, "This category has listings");
  await categories().deleteOne({ _id: new ObjectId(id) });
  res.json({ success: true });
});
