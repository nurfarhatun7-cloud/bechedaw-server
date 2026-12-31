import { Router } from "express";
import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { requireAuth } from "../../middlewares/auth.js";
import { fail } from "../../middlewares/error.js";

export const orderRouter = Router();
orderRouter.use(requireAuth);
const orders = () => getDB().collection("orders");

function list(match: object) {
  return orders()
    .aggregate([
      { $match: match },
      { $sort: { createdAt: -1 } },
      { $lookup: { from: "listings", localField: "listingId", foreignField: "_id", as: "listing" } },
      { $lookup: { from: "users", localField: "buyerId", foreignField: "_id", as: "buyer" } },
      {
        $project: {
          amount: 1, status: 1, paymentStatus: 1, shippingAddress: 1, createdAt: 1,
          title: { $first: "$listing.title" },
          buyerName: { $first: "$buyer.name" },
        },
      },
    ])
    .toArray();
}

orderRouter.get("/mine", async (_req, res) => {
  res.json({ success: true, data: await list({ buyerId: res.locals.user._id }) });
});

orderRouter.get("/sales", async (_req, res) => {
  res.json({ success: true, data: await list({ sellerId: res.locals.user._id }) });
});

orderRouter.post("/", async (req, res) => {
  const listingId = String(req.body?.listingId);
  const address = String(req.body?.address ?? "").trim();
  const phone = String(req.body?.phone ?? "").trim();
  if (!ObjectId.isValid(listingId) || !address || !phone) return fail(res, 400, "Address and phone are required");

  const listing = await getDB().collection("listings").findOne({
    _id: new ObjectId(listingId), status: "active", isDeleted: { $ne: true },
  });
  if (!listing) return fail(res, 404, "This item is not available");
  const buyerId = res.locals.user._id;
  if (listing.sellerId.equals(buyerId)) return fail(res, 400, "You cannot buy your own item");

  const now = new Date();
  const result = await orders().insertOne({
    buyerId,
    sellerId: listing.sellerId,
    listingId: listing._id,
    amount: listing.price,
    status: "pending",
    paymentStatus: "unpaid",
    shippingAddress: { address, phone },
    createdAt: now,
    updatedAt: now,
  });
  res.status(201).json({ success: true, id: result.insertedId });
});

orderRouter.patch("/:id/status", async (req, res) => {
  const id = String(req.params.id);
  const status = String(req.body?.status);
  if (!ObjectId.isValid(id)) return fail(res, 400, "Invalid id");
  const me = res.locals.user._id;

  const rules: Record<string, object> = {
    shipped: { sellerId: me, status: "confirmed", paymentStatus: "paid" },
    delivered: { status: "shipped", $or: [{ buyerId: me }, { sellerId: me }] },
    cancelled: { buyerId: me, status: "pending", paymentStatus: { $ne: "paid" } },
  };
  if (!Object.hasOwn(rules, status)) return fail(res, 400, "Invalid status");

  const result = await orders().updateOne(
    { _id: new ObjectId(id), ...rules[status] },
    { $set: { status, updatedAt: new Date() } },
  );
  if (!result.matchedCount) return fail(res, 403, "This change is not allowed");
  res.json({ success: true });
});