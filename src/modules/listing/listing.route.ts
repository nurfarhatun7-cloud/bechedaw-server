import { Router } from "express";
import { ObjectId, type Document } from "mongodb";
import { getDB } from "../../config/db.js";
import { requireAuth, requireAdmin, requireSeller } from "../../middlewares/auth.js";
import { fail } from "../../middlewares/error.js";

export const listingRouter = Router();
const listings = () => getDB().collection("listings");
const CONDITIONS = ["new", "like-new", "used", "refurbished"];

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const toId = (value: unknown) => (ObjectId.isValid(String(value)) ? new ObjectId(String(value)) : null);

const withCategory: Document[] = [
  { $lookup: { from: "categories", localField: "categoryId", foreignField: "_id", as: "category" } },
  { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
];

async function readBody(body: any) {
  const title = String(body?.title ?? "").trim();
  const description = String(body?.description ?? "").trim();
  const location = String(body?.location ?? "").trim();
  const price = Number(body?.price);
  const condition = String(body?.condition);
  const categoryId = toId(body?.categoryId);
  const images: unknown[] = Array.isArray(body?.images) ? body.images : [];

  if (!title || !description || !location) return null;
  if (!Number.isFinite(price) || price <= 0) return null;
  if (!CONDITIONS.includes(condition) || !categoryId) return null;
  if (!images.length || !images.every((url) => typeof url === "string" && url.startsWith("https://"))) return null;
  if (!(await getDB().collection("categories").findOne({ _id: categoryId, isActive: true }))) return null;

  return { title, description, location, price, condition, categoryId, images };
}

listingRouter.get("/", async (req, res) => {
  const q = req.query as Record<string, string | undefined>;
  const filter: Document = { status: "active", isDeleted: { $ne: true } };

  if (q.search) {
    const regex = { $regex: escapeRegex(String(q.search)), $options: "i" };
    filter.$or = [{ title: regex }, { description: regex }];
  }
  if (q.category) filter.categoryId = toId(q.category);
  if (q.condition) filter.condition = String(q.condition);
  if (q.location) filter.location = { $regex: escapeRegex(String(q.location)), $options: "i" };
  if (q.featured === "true") filter.isFeatured = true;
  if (Number(q.minPrice) || Number(q.maxPrice)) {
    filter.price = {};
    if (Number(q.minPrice)) filter.price.$gte = Number(q.minPrice);
    if (Number(q.maxPrice)) filter.price.$lte = Number(q.maxPrice);
  }

  const sorts: Record<string, Document> = {
    price_asc: { price: 1, _id: 1 },
    price_desc: { price: -1, _id: 1 },
    popular: { views: -1, _id: 1 },
    newest: { createdAt: -1, _id: 1 },
  };
  const sort = sorts[String(q.sort)] ?? sorts.newest;
  const page = Math.max(1, Math.floor(Number(q.page)) || 1);
  const limit = Math.min(48, Math.max(1, Math.floor(Number(q.limit)) || 8));

  const total = await listings().countDocuments(filter);
  const data = await listings()
    .aggregate([{ $match: filter }, { $sort: sort }, { $skip: (page - 1) * limit }, { $limit: limit }, ...withCategory])
    .toArray();
  res.json({ success: true, data, page, totalPages: Math.ceil(total / limit), total });
});

listingRouter.get("/mine", requireAuth, requireSeller, async (_req, res) => {
  const data = await listings()
    .find({ sellerId: res.locals.user._id, isDeleted: { $ne: true } })
    .sort({ createdAt: -1 })
    .toArray();
  res.json({ success: true, data });
});

listingRouter.get("/admin/all", requireAuth, requireAdmin, async (_req, res) => {
  const data = await listings()
    .aggregate([{ $match: { isDeleted: { $ne: true } } }, { $sort: { createdAt: -1 } }, ...withCategory])
    .toArray();
  res.json({ success: true, data });
});

listingRouter.get("/:id", async (req, res) => {
  const _id = toId(req.params.id);
  if (!_id) return fail(res, 404, "Listing not found");
  const updated = await listings().updateOne({ _id, status: "active", isDeleted: { $ne: true } }, { $inc: { views: 1 } });
  if (!updated.matchedCount) return fail(res, 404, "Listing not found");
  const [data] = await listings().aggregate([{ $match: { _id } }, ...withCategory]).toArray();
  res.json({ success: true, data });
});

listingRouter.post("/", requireAuth, requireSeller, async (req, res) => {
  const listing = await readBody(req.body);
  if (!listing) return fail(res, 400, "Please fill in all fields correctly");
  const now = new Date();
  const result = await listings().insertOne({
    ...listing,
    sellerId: res.locals.user._id,
    status: "pending",
    isFeatured: false,
    views: 0,
    createdAt: now,
    updatedAt: now,
  });
  res.status(201).json({ success: true, id: result.insertedId });
});

listingRouter.patch("/:id", requireAuth, requireSeller, async (req, res) => {
  const _id = toId(req.params.id);
  const listing = await readBody(req.body);
  if (!_id || !listing) return fail(res, 400, "Invalid data");
  const result = await listings().updateOne(
    { _id, sellerId: res.locals.user._id, status: { $ne: "sold" }, isDeleted: { $ne: true } },
    { $set: { ...listing, status: "pending", updatedAt: new Date() } },
  );
  if (!result.matchedCount) return fail(res, 404, "Listing not found or already sold");
  res.json({ success: true });
});

listingRouter.delete("/:id", requireAuth, requireSeller, async (req, res) => {
  const _id = toId(req.params.id);
  if (!_id) return fail(res, 400, "Invalid id");
  const result = await listings().updateOne(
    { _id, sellerId: res.locals.user._id },
    { $set: { isDeleted: true, updatedAt: new Date() } },
  );
  if (!result.matchedCount) return fail(res, 404, "Listing not found");
  res.json({ success: true });
});

listingRouter.patch("/:id/review", requireAuth, requireAdmin, async (req, res) => {
  const _id = toId(req.params.id);
  const status = String(req.body?.status);
  if (!_id || !["active", "rejected"].includes(status)) return fail(res, 400, "Invalid data");
  const listing = await listings().findOneAndUpdate(
    { _id, status: "pending" },
    { $set: { status, updatedAt: new Date() } },
  );
  if (!listing) return fail(res, 404, "Pending listing not found");
  await getDB().collection("notifications").insertOne({
    userId: listing.sellerId,
    message: `Your listing "${listing.title}" was ${status === "active" ? "approved" : "rejected"}`,
    isRead: false,
    createdAt: new Date(),
  });
  res.json({ success: true });
});

listingRouter.patch("/:id/feature", requireAuth, requireAdmin, async (req, res) => {
  const _id = toId(req.params.id);
  if (!_id) return fail(res, 400, "Invalid id");
  await listings().updateOne({ _id }, { $set: { isFeatured: req.body?.isFeatured === true } });
  res.json({ success: true });
});
