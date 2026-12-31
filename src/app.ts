import express from "express";
import cors from "cors";
import { env } from "./config/env.js";
import { connectDB } from "./config/db.js";
import { healthRouter } from "./modules/health/health.route.js";
import { categoryRouter } from "./modules/category/category.route.js";
import { listingRouter } from "./modules/listing/listing.route.js";
import { adminRouter } from "./modules/admin/admin.route.js";
import { orderRouter } from "./modules/order/order.route.js";
import { paymentRouter } from "./modules/payment/payment.route.js";
import { reviewRouter } from "./modules/review/review.route.js";
import { assistantRouter } from "./modules/assistant/assistant.route.js";
import { statsRouter } from "./modules/stats/stats.route.js";
import { notFound, errorHandler } from "./middlewares/error.js";

const app = express();


const corsCheck = cors({ origin: env.clientUrl, credentials: true });
app.use(corsCheck);
app.use(express.json());
app.use("/api/health", healthRouter);
app.use(async (_req, _res, next) => {
  await connectDB();
  next();
});
app.use("/api/categories", categoryRouter);
app.use("/api/listings", listingRouter);
app.use("/api/admin", adminRouter);
app.use("/api/orders", orderRouter);
app.use("/api/payments", paymentRouter);
app.use("/api/reviews", reviewRouter);
app.use("/api/assistant", assistantRouter);
app.use("/api/stats", statsRouter);

app.use(notFound);
app.use(errorHandler);

export default app;
export { app };