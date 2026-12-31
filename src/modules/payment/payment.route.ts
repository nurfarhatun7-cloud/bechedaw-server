import { randomUUID } from "node:crypto";
import express, { Router, type Request, type Response } from "express";
import { ObjectId } from "mongodb";
import { env } from "../../config/env.js";
import { getDB } from "../../config/db.js";
import { requireAuth } from "../../middlewares/auth.js";
import { fail } from "../../middlewares/error.js";

export const paymentRouter = Router();
const SSL = "https://sandbox.sslcommerz.com";
const payments = () => getDB().collection("payments");
const back = (res: Response, status: string) => res.redirect(303, `${env.clientUrl}/orders?payment=${status}`);

paymentRouter.get("/mine", requireAuth, async (_req, res) => {
  const mine = await getDB().collection("orders").find({ buyerId: res.locals.user._id }).toArray();
  const data = await payments()
    .find({ orderId: { $in: mine.map((o) => o._id) } }, { projection: { gatewayResponse: 0 } })
    .toArray();
  res.json({ success: true, data });
});

paymentRouter.post("/init", requireAuth, async (req, res) => {
  const orderId = String(req.body?.orderId);
  if (!ObjectId.isValid(orderId)) return fail(res, 400, "Invalid order");
  if (!env.sslStoreId || !env.sslPassword) return fail(res, 503, "Payment is not set up yet");

  const user = res.locals.user;
  const order = await getDB().collection("orders").findOne({
    _id: new ObjectId(orderId), buyerId: user._id, status: "pending", paymentStatus: { $ne: "paid" },
  });
  if (!order) return fail(res, 400, "This order cannot be paid");

  const transactionId = randomUUID().replaceAll("-", "").slice(0, 24);
  await payments().insertOne({
    orderId: order._id, transactionId, amount: order.amount, method: "sslcommerz", status: "pending", createdAt: new Date(),
  });

  const callback = `${env.serverUrl}/api/payments`;
  const body = new URLSearchParams({
    store_id: env.sslStoreId,
    store_passwd: env.sslPassword,
    total_amount: String(order.amount),
    currency: "BDT",
    tran_id: transactionId,
    success_url: `${callback}/success`,
    fail_url: `${callback}/fail`,
    cancel_url: `${callback}/cancel`,
    ipn_url: `${callback}/ipn`,
    cus_name: user.name,
    cus_email: user.email,
    cus_add1: order.shippingAddress.address,
    cus_city: "Dhaka",
    cus_country: "Bangladesh",
    cus_phone: order.shippingAddress.phone,
    shipping_method: "NO",
    product_name: "Pre-owned item",
    product_category: "general",
    product_profile: "general",
  });
  const response = await fetch(`${SSL}/gwprocess/v4/api.php`, { method: "POST", body });
  const data: any = await response.json();
  if (data.status !== "SUCCESS" || !data.GatewayPageURL) return fail(res, 502, "Could not start payment");
  res.json({ success: true, url: data.GatewayPageURL });
});

async function confirm(req: Request) {
  const transactionId = String(req.body?.tran_id ?? "");
  const valId = String(req.body?.val_id ?? "");
  const payment = await payments().findOne({ transactionId });
  if (!payment || !valId) return false;
  if (payment.status === "paid") return true;

  const query = new URLSearchParams({ val_id: valId, store_id: env.sslStoreId, store_passwd: env.sslPassword, format: "json" });
  const response = await fetch(`${SSL}/validator/api/validationserverAPI.php?${query}`);
  const data: any = await response.json();
  const valid = ["VALID", "VALIDATED"].includes(data.status)
    && data.tran_id === transactionId
    && Number(data.amount) === payment.amount;
  if (!valid) return false;

  const db = getDB();
  const order = await db.collection("orders").findOne({ _id: payment.orderId });
  if (!order) return false;

  // Only one order can claim an item
  const claim = await db.collection("listings").updateOne(
    { _id: order.listingId, $or: [{ status: "active" }, { soldOrderId: order._id }] },
    { $set: { status: "sold", soldOrderId: order._id } },
  );
  const updated = await db.collection("orders").updateOne(
    { _id: order._id, paymentStatus: { $ne: "paid" } },
    { $set: { paymentStatus: "paid", status: claim.matchedCount ? "confirmed" : "cancelled", updatedAt: new Date() } },
  );
  await payments().updateOne({ transactionId }, { $set: { status: "paid", gatewayResponse: data } });

  if (updated.modifiedCount) {
    const createdAt = new Date();
    const notes = claim.matchedCount
      ? [
          { userId: order.buyerId, message: "Your payment was successful", isRead: false, createdAt },
          { userId: order.sellerId, message: "You have a new paid order", isRead: false, createdAt },
        ]
      : [{ userId: order.buyerId, message: "Item already sold. A refund is needed.", isRead: false, createdAt }];
    await db.collection("notifications").insertMany(notes);
  }
  return Boolean(claim.matchedCount);
}

const form = express.urlencoded({ extended: false });

paymentRouter.post("/success", form, async (req, res) => back(res, (await confirm(req)) ? "success" : "failed"));
paymentRouter.post("/ipn", form, async (req, res) => {
  await confirm(req);
  res.sendStatus(200);
});

// These callbacks are not verified, so they never change any data
paymentRouter.post("/fail", (_req, res) => back(res, "failed"));
paymentRouter.post("/cancel", (_req, res) => back(res, "cancelled"));