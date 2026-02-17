import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    // 1. Create a test user (using Prisma instead of raw MongoDB)
    const user = await prisma.user.create({
      data: {
        name: "Test User",
        email: `test-${Date.now()}@letschat.com`, // unique email each time
        password: "hashed_password_placeholder",
      },
    });

    // 2. Read it back to confirm it was stored
    const savedUser = await prisma.user.findUnique({
      where: { id: user.id },
    });

    // 3. Count total users to show accumulation
    const totalUsers = await prisma.user.count();

    return NextResponse.json({
      status: "success",
      connection: "Prisma + MongoDB connected successfully",
      created: savedUser,
      totalUsers,
    });
  } catch (error) {
    return NextResponse.json(
      {
        status: "error",
        error: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
