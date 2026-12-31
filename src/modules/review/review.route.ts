import { Router } from "express";
import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { requireAuth } from "../../middlewares/auth.js";
import { fail } from "../../middlewares/error.js";

export const reviewRouter = Router();
const reviews = () => getDB().collection("reviews");

reviewRouter.get("/latest", async (_req, res) => {
  const data = await reviews()
    .find({}, { projection: { rating: 1, comment: 1 } })
    .sort({ createdAt: -1 })
    .limit(3)
    .toArray();
  res.json({ success: true, data });
});

reviewRouter.post("/", requireAuth, async (req, res) => {
  const orderId = String(req.body?.orderId);
  const rating = Number(req.body?.rating);
  const comment = String(req.body?.comment ?? "").trim();
  if (!ObjectId.isValid(orderId) || !Number.isInteger(rating) || rating < 1 || rating > 5 || !comment) {
    return fail(res, 400, "Give a rating from 1 to 5 and a comment");
  }
  const order = await getDB().collection("orders").findOne({
    _id: new ObjectId(orderId), buyerId: res.locals.user._id, status: "delivered",
  });
  if (!order) return fail(res, 403, "You can only review your delivered orders");
  if (await reviews().findOne({ orderId: order._id })) return fail(res, 409, "Already reviewed");

  await reviews().insertOne({
    orderId: order._id, reviewerId: order.buyerId, sellerId: order.sellerId, listingId: order.listingId,
    rating, comment, createdAt: new Date(),
  });
  res.status(201).json({ success: true });
});