import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// ─── Find or Create a Direct Conversation ────────────────────────────
// Called when a user clicks on another user in the sidebar.
// If a direct conversation already exists between the two users, return it.
// If not, create a new one with both users as members.
export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { participantId } = await request.json();

    if (!participantId) {
      return NextResponse.json(
        { error: "participantId is required" },
        { status: 400 }
      );
    }

    if (participantId === session.user.id) {
      return NextResponse.json(
        { error: "Cannot create a conversation with yourself" },
        { status: 400 }
      );
    }

    const currentUserId = session.user.id;

    // Search for an existing direct conversation where BOTH users are members.
    // A "direct" conversation has exactly 2 members. We look for conversations
    // where the current user is a member AND the participant is also a member.
    const existingConversation = await prisma.conversation.findFirst({
      where: {
        type: "direct",
        AND: [
          { members: { some: { userId: currentUserId } } },
          { members: { some: { userId: participantId } } },
        ],
      },
      select: {
        id: true,
        type: true,
        createdAt: true,
      },
    });

    if (existingConversation) {
      return NextResponse.json(existingConversation);
    }

    // No existing conversation — create a new one with both users as members
    const newConversation = await prisma.conversation.create({
      data: {
        type: "direct",
        members: {
          create: [
            { userId: currentUserId, role: "member" },
            { userId: participantId, role: "member" },
          ],
        },
      },
      select: {
        id: true,
        type: true,
        createdAt: true,
      },
    });

    return NextResponse.json(newConversation, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Something went wrong" },
      { status: 500 }
    );
  }
}
