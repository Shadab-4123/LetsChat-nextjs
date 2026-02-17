import { PrismaClient } from "@/lib/generated/prisma/client";

// Same singleton pattern as db.ts — store on globalThis so
// Next.js hot reloads don't create a new connection every time you save a file
const globalForPrisma = globalThis as typeof globalThis & {
  prisma?: PrismaClient;
};

// If a client already exists on globalThis, reuse it. Otherwise create a new one.
export const prisma = globalForPrisma.prisma ?? new PrismaClient();

// In development, save the client to globalThis so the next hot reload reuses it.
// In production, this line is skipped — only one instance is ever created.
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
