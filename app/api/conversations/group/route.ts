import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// ─── Create a Group Conversation ──────────────────────────────────────
// Creates a new group conversation with the given name and members.
// The current user is automatically added as admin.
// Group names must be unique.
export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { name, memberIds } = await request.json();

    // Validate name
    if (!name || typeof name !== "string" || !name.trim()) {
      return NextResponse.json(
        { error: "Group name is required" },
        { status: 400 }
      );
    }

    // Validate memberIds
    if (!Array.isArray(memberIds) || memberIds.length < 2) {
      return NextResponse.json(
        { error: "At least 2 members are required to create a group" },
        { status: 400 }
      );
    }

    const trimmedName = name.trim();
    const currentUserId = session.user.id;

    // Check name uniqueness among group conversations
    const existing = await prisma.conversation.findFirst({
      where: {
        type: "group",
        name: trimmedName,
      },
    });

    if (existing) {
      return NextResponse.json(
        { error: "A group with this name already exists" },
        { status: 409 }
      );
    }

    // Filter out current user from memberIds if accidentally included
    const otherMemberIds = memberIds.filter(
      (id: string) => id !== currentUserId
    );

    // Create the group conversation
    const conversation = await prisma.conversation.create({
      data: {
        type: "group",
        name: trimmedName,
        members: {
          create: [
            { userId: currentUserId, role: "admin" },
            ...otherMemberIds.map((id: string) => ({
              userId: id,
              role: "member" as const,
            })),
          ],
        },
      },
      include: {
        members: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                avatar: true,
                email: true,
                isOnline: true,
              },
            },
          },
        },
      },
    });

    return NextResponse.json(conversation, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Something went wrong",
      },
      { status: 500 }
    );
  }
}
