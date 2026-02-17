import { MongoClient, ServerApiVersion } from "mongodb";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL environment variable is not set");
}

const uri = process.env.DATABASE_URL;

const options = {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
};

// Singleton pattern: reuse connection across hot reloads in dev
let client: MongoClient;
let clientPromise: Promise<MongoClient>;

const globalWithMongo = globalThis as typeof globalThis & {
  _mongoClientPromise?: Promise<MongoClient>;
};
// - globalThis is a global variable that survives across Next.js hot reloads in development. Without this, every time you save a file, Next.js reloads and creates a new connection. After 10 saves you'd have 10 open connections, eventually hitting MongoDB's connection limit.

if (process.env.NODE_ENV === "development") {
  if (!globalWithMongo._mongoClientPromise) {
    client = new MongoClient(uri, options);
    globalWithMongo._mongoClientPromise = client.connect();
  }
  clientPromise = globalWithMongo._mongoClientPromise;
} else {
  client = new MongoClient(uri, options);
  clientPromise = client.connect();
}

export default clientPromise;
