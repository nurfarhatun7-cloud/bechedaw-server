import { MongoClient } from "mongodb";
import { env } from "./env.js";

let client: MongoClient | null = null;
let connecting: Promise<void> | null = null;

async function open() {
  if (!env.mongoUri) throw new Error("MONGODB_URI is missing in the .env file");
  const next = new MongoClient(env.mongoUri);
  await next.connect();
  const db = next.db(env.dbName);
  await db.collection("reviews").createIndex({ orderId: 1 }, { unique: true });
  await db.collection("payments").createIndex({ transactionId: 1 }, { unique: true });
  client = next;
  console.log("MongoDB connected");
}

export function connectDB() {
  connecting ??= open().catch((error) => {
    connecting = null;
    throw error;
  });
  return connecting;
}

export function getDB() {
  if (!client) throw new Error("Database is not connected yet");
  return client.db(env.dbName);
}