import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// ─── GET: Fetch Messages with Cursor-Based Pagination ─────────────────
// Query params:
//   ?cursor=<message-id>  — fetch messages OLDER than this message (omit for latest)
//   ?limit=50             — how many messages to return (default 50)
//
// Returns: { messages: [...], hasMore: boolean, nextCursor: string | null }
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id: conversationId } = await params;

    // Verify current user is a member of this conversation
    const membership = await prisma.conversationMember.findFirst({
      where: {
        conversationId,
        userId: session.user.id,
      },
    });

    if (!membership) {
      return NextResponse.json(
        { error: "You are not a member of this conversation" },
        { status: 403 }
      );
    }

    const searchParams = request.nextUrl.searchParams;
    const cursor = searchParams.get("cursor");
    const limit = Math.min(parseInt(searchParams.get("limit") || "50"), 100);

    // Build the where clause. If a cursor is provided, fetch messages
    // with createdAt BEFORE the cursor message's createdAt.
    let whereClause: Record<string, unknown> = { conversationId };

    if (cursor) {
      const cursorMessage = await prisma.message.findUnique({
        where: { id: cursor },
        select: { createdAt: true },
      });

      if (cursorMessage) {
        whereClause = {
          conversationId,
          createdAt: { lt: cursorMessage.createdAt },
        };
      }
    }

    // Fetch limit+1 messages to determine if there are more
    const messages = await prisma.message.findMany({
      where: whereClause,
      orderBy: { createdAt: "desc" },
      take: limit + 1,
      include: {
        sender: {
          select: { id: true, name: true, avatar: true },
        },
      },
    });

    // If we got more than limit, there are older messages
    const hasMore = messages.length > limit;
    if (hasMore) {
      messages.pop(); // remove the extra one
    }

    // Reverse to chronological order (oldest → newest)
    messages.reverse();

    const nextCursor = hasMore && messages.length > 0 ? messages[0].id : null;

    return NextResponse.json({ messages, hasMore, nextCursor });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Something went wrong" },
      { status: 500 }
    );
  }
}
