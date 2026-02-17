import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";

// ─── ONLINE STATUS: Layer 1 (Initial Load) ─────────────────────────
// When a user opens /chat, this endpoint is called ONCE to get all users.
// The isOnline field is read from the DB — it's kept in sync by server.ts
// which writes isOnline: true on socket connect, false on disconnect.
//
// After this initial fetch, real-time updates come through socket events
// (see chat/page.tsx — ONLINE STATUS: Layer 2). This endpoint is NOT
// called again — it only provides the starting snapshot.
export async function GET() {
  try {
    const session = await getServerSession(authOptions);

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const users = await prisma.user.findMany({
      where: {
        id: { not: session.user.id },
      },
      select: {
        id: true,
        name: true,
        email: true,
        avatar: true,
        status: true,
        isOnline: true,  // read from DB — synced by server.ts on socket connect/disconnect
        lastSeen: true,
      },
      orderBy: [
        { isOnline: "desc" },  // online users first
        { name: "asc" },       // then alphabetical
      ],
    });

    return NextResponse.json(users);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Something went wrong" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { name, email, password, latitude, longitude } = body;

    // Validate required fields
    if (!name || !email || !password) {
      return NextResponse.json(
        { error: "Name, email, and password are required" },
        { status: 400 }
      );
    }

    // Check if email already exists
    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      return NextResponse.json(
        { error: "A user with this email already exists" },
        { status: 409 }
      );
    }

    // Hash the password — 12 salt rounds (never store plain text passwords)
    const hashedPassword = await bcrypt.hash(password, 12);

    // Create the user with hashed password
    const user = await prisma.user.create({
      data: {
        name,
        email,
        password: hashedPassword,
        ...(typeof latitude === "number" && typeof longitude === "number"
          ? { latitude, longitude }
          : {}),
      },
    });

    // Return user without password
    const { password: _, ...userWithoutPassword } = user;
    return NextResponse.json(userWithoutPassword, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Something went wrong" },
      { status: 500 }
    );
  }
}
