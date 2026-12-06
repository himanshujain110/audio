import { MongoClient, type Db } from "mongodb";
import { config } from "./config.js";

let client: MongoClient | undefined;
let database: Db | undefined;

export function getDb(): Db {
  if (!database) {
    throw new Error("MongoDB is not connected");
  }
  return database;
}

/**
 * Connects to the cluster and selects the configured database.
 * MongoDB only keeps a database after it has a collection, so a fresh
 * database gets one empty collection so it shows up on the cluster.
 */
export async function connectDatabase(): Promise<Db> {
  if (database) return database;

  client = new MongoClient(config.mongoUri);
  await client.connect();

  const db = client.db(config.mongoDbName);
  await db.command({ ping: 1 });

  const collections = await db
    .listCollections({}, { nameOnly: true })
    .toArray();
  if (collections.length === 0) {
    await db.createCollection("recordings");
    console.log(`[mongo] created database "${config.mongoDbName}"`);
  }

  database = db;
  console.log(`[mongo] connected to database "${config.mongoDbName}"`);
  return database;
}

export async function closeDatabase(): Promise<void> {
  await client?.close();
  client = undefined;
  database = undefined;
}
