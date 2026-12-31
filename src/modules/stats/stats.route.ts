import { Router } from "express";
import type { Document } from "mongodb";
import { getDB } from "../../config/db.js";
import { requireAuth } from "../../middlewares/auth.js";

export const statsRouter = Router();
statsRouter.use(requireAuth);

const run = (name: string, pipeline: Document[]) => getDB().collection(name).aggregate(pipeline).toArray();
const byStatus = (match: Document) => [{ $match: match }, { $group: { _id: "$status", count: { $sum: 1 } } }];
const monthly = (match: Document) => [
  { $match: match },
  { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, count: { $sum: 1 }, total: { $sum: "$amount" } } },
  { $sort: { _id: 1 } },
];

statsRouter.get("/", async (_req, res) => {
  const { _id, role } = res.locals.user;
  const admin = role === "admin";
  const orderMatch = admin ? {} : role === "seller" ? { sellerId: _id } : { buyerId: _id };
  const listingMatch = { isDeleted: { $ne: true }, ...(admin ? {} : { sellerId: _id }) };

  const data: Record<string, unknown> = {
    orders: await run("orders", byStatus(orderMatch)),
    monthlyOrders: await run("orders", monthly(orderMatch)),
    monthlyRevenue: await run("orders", monthly({ ...orderMatch, paymentStatus: "paid" })),
  };
  if (role !== "user") {
    data.listings = await run("listings", byStatus(listingMatch));
    data.monthlyListings = await run("listings", monthly(listingMatch));
  }
  if (admin) {
    data.users = await run("users", [{ $group: { _id: "$role", count: { $sum: 1 } } }]);
    data.sellerApplications = await run("sellerApplications", byStatus({}));
    data.approvalTrends = await run("sellerApplications", monthly({ status: "approved" }));
    data.popularCategories = await run("listings", [
      { $match: listingMatch },
      { $group: { _id: "$categoryId", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 5 },
      { $lookup: { from: "categories", localField: "_id", foreignField: "_id", as: "category" } },
      { $project: { _id: { $first: "$category.name" }, count: 1 } },
    ]);
  }
  res.json({ success: true, data });
});