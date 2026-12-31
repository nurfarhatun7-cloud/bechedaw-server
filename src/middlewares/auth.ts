import type { RequestHandler } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import { env } from "../config/env.js";
import { getDB } from "../config/db.js";
import { fail } from "./error.js";

const jwks = createRemoteJWKSet(new URL("/api/auth/jwks", env.clientUrl));

export const requireAuth: RequestHandler = async (req, res, next) => {
  const token = req.headers.authorization?.replace("Bearer ", "");
  if (!token) return fail(res, 401, "Please log in");

  let userId = "";
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer: env.clientUrl, audience: env.clientUrl });
    userId = payload.sub ?? "";
  } catch {
    return fail(res, 401, "Invalid or expired token");
  }

  if (!ObjectId.isValid(userId)) return fail(res, 401, "Invalid user");
  const user = await getDB().collection("users").findOne({ _id: new ObjectId(userId) });
  if (!user) return fail(res, 401, "User not found");
  if (user.isBanned) return fail(res, 403, "Your account is banned");

  res.locals.user = user;
  next();
};

export const requireAdmin: RequestHandler = (_req, res, next) => {
  if (res.locals.user.role !== "admin") return fail(res, 403, "Admin only");
  next();
};

export const requireSeller: RequestHandler = (_req, res, next) => {
  const { role, sellerStatus } = res.locals.user;
  if (role !== "seller" || sellerStatus !== "approved") return fail(res, 403, "Approved sellers only");
  next();
};
