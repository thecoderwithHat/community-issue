// Serverless-safe MongoDB client singleton for Next.js API routes and server libraries.
import { MongoClient, type Db } from "mongodb";

declare global {
  var _mongoClientPromise: Promise<MongoClient> | undefined;
}

const dbName = process.env.MONGODB_DB || "community_issue";

/**
 * Returns a connected MongoDB database instance, reusing the client connection
 * across hot reloads in development and warm serverless invocations in production.
 */
export async function getMongoDb(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is not configured in environment variables.");
  }

  if (!globalThis._mongoClientPromise) {
    const client = new MongoClient(uri);
    globalThis._mongoClientPromise = client.connect().catch((error) => {
      // Reset cached promise on connection failure so subsequent calls can retry.
      globalThis._mongoClientPromise = undefined;
      throw error;
    });
  }

  const client = await globalThis._mongoClientPromise;
  return client.db(dbName);
}
