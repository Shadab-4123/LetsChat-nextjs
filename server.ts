import { createServer } from "node:http";
import next from "next";
import { Server } from "socket.io";
import type {
  ServerToClientEvents,
  ClientToServerEvents,
  SocketData,
} from "./types/socket";

const dev = process.env.NODE_ENV !== "production";
const hostname = dev ? "localhost" : "0.0.0.0";
const port = parseInt(process.env.PORT || "3000", 10);

// Initialize Next.js
const app = next({ dev, hostname, port });
const handler = app.getRequestHandler();

app.prepare().then(async () => {
  // ─── IMPORTANT: PrismaClient is created AFTER app.prepare() ────────
  // Next.js loads .env during app.prepare(). If we create PrismaClient
  // before that, DATABASE_URL won't be in process.env and all DB writes
  // will silently fail. Dynamic import ensures .env is loaded first.
  const { PrismaClient } = await import("./lib/generated/prisma/client");
  const prisma = new PrismaClient();

  // Reset all users to offline on server start.
  // If the server crashed or restarted, users might still have isOnline: true
  // in the DB from the previous session. This cleans that up.
  // Uses individual updates instead of updateMany to avoid requiring transactions.
  const staleOnlineUsers = await prisma.user.findMany({
    where: { isOnline: true },
    select: { id: true },
  });
  await Promise.all(
    staleOnlineUsers.map((u) =>
      prisma.user.update({ where: { id: u.id }, data: { isOnline: false } })
    )
  );

  // Create ONE HTTP server — shared by Next.js and Socket.io
  const httpServer = createServer(handler);

  // Attach Socket.io to the same server
  const io = new Server<ClientToServerEvents, ServerToClientEvents, {}, SocketData>(httpServer);

  // ─── ONLINE PRESENCE: In-memory map ──────────────────────────────
  // Tracks which users are currently connected: userId → socketId
  // This is the SOURCE OF TRUTH for real-time presence.
  // The DB field User.isOnline is synced to this on connect/disconnect
  // so that GET /api/users returns correct status on initial page load.
  const onlineUsers = new Map<string, string>();

  io.on("connection", (socket) => {
    console.log(`Socket connected: ${socket.id}`);

    // ─── STEP 1: AUTHENTICATE ──────────────────────────────────────
    // The client sends userId and userName via socket.auth (set in chat/page.tsx)
    // before calling socket.connect(). We read it from the handshake here.
    const { userId, userName } = socket.handshake.auth as {
      userId?: string;
      userName?: string;
    };

    if (!userId || !userName) {
      console.log("Socket rejected: missing auth data");
      socket.disconnect();
      return;
    }

    // Store user data on the socket instance for use in event handlers
    socket.data.userId = userId;
    socket.data.userName = userName;

    // ─── STEP 2: MARK USER ONLINE ──────────────────────────────────
    // 2a. Add to in-memory map (for real-time tracking)
    onlineUsers.set(userId, socket.id);

    // 2b. Broadcast "user:online" to ALL connected clients.
    //     Every client's socket.on("user:online") handler will fire,
    //     updating their local onlineUserIds set → green dot appears.
    //     (See chat/page.tsx — ONLINE STATUS: Layer 2)
    io.emit("user:online", userId);

    // 2c. Persist to DB so GET /api/users returns isOnline: true
    //     for users who join AFTER this user connected.
    //     (See api/users/route.ts — ONLINE STATUS: Layer 1)
    prisma.user.update({
      where: { id: userId },
      data: { isOnline: true, lastSeen: new Date() },
    }).catch((err) => console.error("Failed to update online status:", err));

    // 2d. Send the full list of currently online userIds to THIS socket only.
    //     Why? Layer 1 (DB read) might be stale or might not have completed yet.
    //     This ensures the new client has a perfectly accurate picture right away.
    //     We use socket.emit (not io.emit) because only this new client needs it.
    //     (See chat/page.tsx — "users:online-list" listener)
    socket.emit("users:online-list", Array.from(onlineUsers.keys()));

    console.log(`User online: ${userName} (${userId})`);

    // ─── MESSAGING ───
    socket.on("message:send", async (data) => {
      try {
        // 1. Save message to MongoDB
        const savedMessage = await prisma.message.create({
          data: {
            content: data.content,
            type: data.type || "text",
            senderId: userId,
            conversationId: data.conversationId,
          },
          include: {
            sender: {
              select: { id: true, name: true, avatar: true },
            },
          },
        });

        // 2. Update conversation's denormalized lastMessage fields
        //    (for fast chat list loading later)
        prisma.conversation.update({
          where: { id: data.conversationId },
          data: {
            lastMessageText: data.type === "image" ? "📷 Image" : data.content,
            lastMessageSender: userId,
            lastMessageAt: savedMessage.createdAt,
          },
        }).catch((err) => console.error("Failed to update conversation lastMessage:", err));

        // 3. Broadcast the SAVED message (with real DB id) to everyone in the room
        io.to(data.conversationId).emit("message:receive", {
          id: savedMessage.id,
          content: savedMessage.content,
          type: savedMessage.type,
          senderId: savedMessage.senderId,
          sender: savedMessage.sender,
          conversationId: savedMessage.conversationId,
          createdAt: savedMessage.createdAt.toISOString(),
        });
      } catch (err) {
        console.error("Failed to save message:", err);
      }
    });

    // ─── ROOMS ───
    socket.on("conversation:join", (conversationId) => {
      socket.join(conversationId);
      console.log(`${userName} joined room: ${conversationId}`);
    });

    socket.on("conversation:leave", (conversationId) => {
      socket.leave(conversationId);
      console.log(`${userName} left room: ${conversationId}`);
    });

    // ─── TYPING INDICATORS ───
    socket.on("typing:start", (conversationId) => {
      socket.to(conversationId).emit("user:typing", {
        userId,
        conversationId,
      });
    });

    socket.on("typing:stop", (conversationId) => {
      socket.to(conversationId).emit("user:stop-typing", {
        userId,
        conversationId,
      });
    });

    // ─── STEP 3: MARK USER OFFLINE ON DISCONNECT ───────────────────
    socket.on("disconnect", () => {
      // 3a. Remove from in-memory map
      onlineUsers.delete(userId);

      // 3b. Broadcast "user:offline" to all clients → green dot disappears
      io.emit("user:offline", userId);

      // 3c. Persist to DB so GET /api/users returns isOnline: false
      //     for users who load the page AFTER this user left.
      prisma.user.update({
        where: { id: userId },
        data: { isOnline: false, lastSeen: new Date() },
      }).catch((err) => console.error("Failed to update offline status:", err));

      console.log(`User offline: ${userName} (${userId})`);
    });
  });

  httpServer
    .once("error", (err) => {
      console.error(err);
      process.exit(1);
    })
    .listen(port, () => {
      console.log(`> Ready on http://${hostname}:${port}`);
    });
});
