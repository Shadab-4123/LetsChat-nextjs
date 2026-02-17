 Step 1: Initialize Prisma

  npx prisma init --datasource-provider mongodb

  What this does:
  - Creates a prisma/ folder in your project
  - Creates prisma/schema.prisma — the file where you define your database models
  - Sets the provider to mongodb (instead of default PostgreSQL)
  - Updates your .env with a placeholder DATABASE_URL (you already have one, so you'll keep yours)

  After this, your project has:
  letschat/
  ├── prisma/
  │   └── schema.prisma    ← NEW (empty template)
  ├── .env                 ← already exists, may get a placeholder added
  ├── app/
  ├── lib/
  └── ...

  ---
  Step 2: Configure prisma/schema.prisma

  Open the generated prisma/schema.prisma and replace its content with your chat app models:

  generator client {
    provider = "prisma-client-js"
  }

  datasource db {
    provider = "mongodb"
    url      = env("DATABASE_URL")
  }

  What each block does:

  - generator client — Tells Prisma to generate a JavaScript/TypeScript client. When you run npx prisma generate, it reads this and creates all the typed functions (prisma.user.create,
  prisma.message.findMany, etc.)
  - datasource db — Tells Prisma "I'm using MongoDB, and here's where to find the connection string". env("DATABASE_URL") reads from your .env file

  Then you add your models (User, Conversation, Message, etc.) below these blocks. Each model becomes a MongoDB collection.

  ---
  Step 3: Make sure your .env has the correct DATABASE_URL

  Your .env should have:
  DATABASE_URL="mongodb+srv://shubhsatya040302_db_user:mIv2zEZHrLWiFG7g@cluster0.w6f9olx.mongodb.net/letschat?appName=Cluster0"

  Important: Notice I added /letschat before the ?. This tells Prisma which database name to use. Without it, Prisma doesn't know which database to create collections in and will throw an error.

  ---
  Step 4: Define your models in the schema

  This is where you design your User, Conversation, Message etc. in prisma/schema.prisma. We'll write the full chat schema together after setup.

  ---
  Step 5: Push the schema to MongoDB

  npx prisma db push

  What this does:
  - Reads your schema.prisma
  - Connects to your MongoDB Atlas cluster
  - Creates the collections (users, conversations, messages, etc.)
  - Creates the indexes (like @unique on email)
  - Does NOT delete existing data — it only adds what's missing

  Note: In SQL databases, Prisma uses "migrations" (versioned changes). With MongoDB, db push is the way — no migration files needed.

  ---
  Step 6: Generate the Prisma Client

  npx prisma generate

  What this does:
  - Reads your schema.prisma
  - Auto-generates TypeScript types + query functions inside node_modules/@prisma/client
  - After this, you can write prisma.user.create(...) and get full autocomplete

  When to re-run this: Every time you change schema.prisma (add a field, add a model, change a relation).

  ---
  Step 7: Create a Prisma singleton for Next.js

  Create lib/prisma.ts — this is like your current lib/db.ts but for Prisma:

  import { PrismaClient } from "@prisma/client";

  const globalForPrisma = globalThis as typeof globalThis & {
    prisma?: PrismaClient;
  };

  export const prisma = globalForPrisma.prisma ?? new PrismaClient();

  if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

  What this does:
  - Same singleton pattern as your lib/db.ts — stores the client on globalThis so Next.js hot reloads don't create 50 connections
  - In production, creates one client normally

  ---
  Step 8: Use it in your API routes

  import { prisma } from "@/lib/prisma";

  const user = await prisma.user.create({
    data: { name: "Satyam", email: "satyam@test.com", password: hashed },
  });

  Full autocomplete, full type safety — working.

  ---
  Step 9 (optional): Open Prisma Studio

  npx prisma studio

  What this does:
  - Opens a visual browser UI at http://localhost:5555
  - You can see all your collections, browse documents, edit data, add rows — like a mini MongoDB Atlas dashboard but tied to your schema

  ---
  Summary of commands
  ┌───────────────────────────────────────────────┬───────────────────────┬──────────────────────────────┐
  │                    Command                    │      When to run      │         What it does         │
  ├───────────────────────────────────────────────┼───────────────────────┼──────────────────────────────┤
  │ npx prisma init --datasource-provider mongodb │ Once (setup)          │ Creates prisma/schema.prisma │
  ├───────────────────────────────────────────────┼───────────────────────┼──────────────────────────────┤
  │ npx prisma db push                            │ After changing schema │ Syncs schema → MongoDB Atlas │
  ├───────────────────────────────────────────────┼───────────────────────┼──────────────────────────────┤
  │ npx prisma generate                           │ After changing schema │ Generates typed client code  │
  ├───────────────────────────────────────────────┼───────────────────────┼──────────────────────────────┤
  │ npx prisma studio                             │ Anytime (optional)    │ Visual data browser          │
  └───────────────────────────────────────────────┴───────────────────────┴──────────────────────────────┘
  The typical workflow after setup is: edit schema → db push → generate → use in code.