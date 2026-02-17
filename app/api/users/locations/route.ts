import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Public endpoint — no auth required (landing page visitors aren't logged in)
export async function GET() {
  try {
    const users = await prisma.user.findMany({
      where: {
        latitude: { isSet: true },
        longitude: { isSet: true },
      },
      select: {
        name: true,
        latitude: true,
        longitude: true,
      },
    });

    return NextResponse.json(users);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Something went wrong" },
      { status: 500 }
    );
  }
}
