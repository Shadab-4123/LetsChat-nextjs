# LetsChat — Socket.io Setup & Configuration

## Why Socket.io for a Chat App?

### The Problem: HTTP is Request-Response

Normal HTTP (what `fetch()` does) works like this:
```
Browser: "Hey server, any new messages?"     → Server: "Nope"
Browser: (waits 2 seconds)
Browser: "Hey server, any new messages?"     → Server: "Nope"
Browser: (waits 2 seconds)
Browser: "Hey server, any new messages?"     → Server: "Yes, here's one!"
```

This is called **polling** — the browser keeps asking. It's wasteful:
- 90% of requests return nothing
- There's always a delay (up to 2 seconds in this example)
- Server handles thousands of useless requests

### The Solution: WebSockets (what Socket.io uses)

```
Browser: "Hey server, let's keep a line open"
Server:  "Ok, connection established"
         ───── persistent connection ─────
Server:  "New message from Satyam!" (pushes instantly)
Server:  "Satyam is typing..." (pushes instantly)
Server:  "Satyam went offline" (pushes instantly)
```

The connection stays open. The server **pushes** data to the browser the instant something happens. No polling, no delay.

### Why Socket.io and Not Raw WebSockets?

| Feature | Raw WebSocket | Socket.io |
|---|---|---|
| Basic connection | Yes | Yes |
| Auto-reconnect on disconnect | No (build yourself) | Built-in |
| Fallback if WebSocket blocked | No (just fails) | Falls back to HTTP polling |
| Rooms (group messaging) | No (build yourself) | `socket.join("room1")` |
| Broadcasting | No (loop yourself) | `io.to("room1").emit(...)` |
| Acknowledgments (delivery confirmation) | No | Built-in |
| Binary data (images/files) | Manual | Automatic |
| TypeScript types | Basic | Full typed events |

Socket.io wraps WebSockets with reliability features that a chat app needs.

---

## Architecture: How Socket.io Fits in Next.js

### The Challenge

Next.js runs as **serverless functions** by default — each API request spins up, runs, and dies. WebSockets need a **persistent server** that stays alive. These are fundamentally incompatible.

### The Solution: Custom Server

We create a `server.ts` that:
1. Creates an HTTP server
2. Attaches Next.js to it (handles pages, API routes)
3. Attaches Socket.io to the SAME server (handles real-time events)

```
                    ┌─────────────────────────────────┐
                    │        HTTP Server (Node.js)     │
                    │                                   │
 Browser ──────────▶│  /login, /chat, /api/*            │
 (pages, API)       │  → Next.js handles these          │
                    │                                   │
 Browser ──────────▶│  WebSocket connection              │
 (real-time)        │  → Socket.io handles these        │
                    │                                   │
                    └─────────────────────────────────┘
```

Both share port 3000. The browser connects to one server for everything.

---

## File Structure We'll Create

```
letschat/
├── server.ts                    ← Custom server (Next.js + Socket.io)
├── lib/
│   └── socket.ts                ← Client-side socket instance
├── types/
│   └── socket.ts                ← Shared TypeScript event types
├── app/
│   └── chat/
│       └── page.tsx             ← Chat page that uses the socket
└── package.json                 ← Updated dev/start scripts
```

---

## Step-by-Step Setup

### Step 1: Install Dependencies

```bash
npm install socket.io-client
```

We already have `socket.io` (server). We need `socket.io-client` (browser).

| Package | Where it runs | What it does |
|---|---|---|
| `socket.io` | Server (server.ts) | Creates the WebSocket server, manages rooms, broadcasts |
| `socket.io-client` | Browser (React components) | Connects to the server, sends/receives events |

### Step 2: Define Typed Events

```ts
// types/socket.ts

// Events the SERVER sends TO the client (browser listens)
interface ServerToClientEvents {
  "message:receive": (message: {
    id: string;
    content: string;
    senderId: string;
    senderName: string;
    conversationId: string;
    createdAt: string;
  }) => void;

  "user:online": (userId: string) => void;
  "user:offline": (userId: string) => void;
  "user:typing": (data: { userId: string; conversationId: string }) => void;
  "user:stop-typing": (data: { userId: string; conversationId: string }) => void;
}

// Events the CLIENT sends TO the server (server listens)
interface ClientToServerEvents {
  "message:send": (data: {
    content: string;
    conversationId: string;
  }) => void;

  "conversation:join": (conversationId: string) => void;
  "conversation:leave": (conversationId: string) => void;
  "typing:start": (conversationId: string) => void;
  "typing:stop": (conversationId: string) => void;
}

// Data attached to each socket connection
interface SocketData {
  userId: string;
  userName: string;
}
```

**Why define types?**

Without types:
```ts
socket.emit("mesage:send", { contentt: "hi" });
//           ^^^^^ typo       ^^^^^^^^ typo
// No error. Silent bug. Message never arrives.
```

With types:
```ts
socket.emit("mesage:send", { contentt: "hi" });
//           ^^^^^ TypeScript error: not a valid event
//                          ^^^^^^^^ TypeScript error: not a valid field
```

**Why separate `ServerToClientEvents` and `ClientToServerEvents`?**

Because they flow in opposite directions:
```
CLIENT ──── ClientToServerEvents ───▶ SERVER
CLIENT ◀─── ServerToClientEvents ──── SERVER
```

The client can only EMIT events from `ClientToServerEvents` and LISTEN to events from `ServerToClientEvents`. This prevents accidentally emitting a server-only event from the client.

### Step 3: Create the Custom Server

```ts
// server.ts
import { createServer } from "node:http";
import next from "next";
import { Server } from "socket.io";

const dev = process.env.NODE_ENV !== "production";
const hostname = "localhost";
const port = 3000;

// Initialize Next.js
const app = next({ dev, hostname, port });
const handler = app.getRequestHandler();

app.prepare().then(() => {
  // Create ONE HTTP server
  const httpServer = createServer(handler);

  // Attach Socket.io to the SAME server
  const io = new Server(httpServer, {
    // types go here as generics
  });

  // Track which users are online: userId → socketId
  const onlineUsers = new Map<string, string>();

  io.on("connection", (socket) => {
    const userId = socket.data.userId;
    console.log(`User connected: ${userId}`);

    // Mark user as online
    onlineUsers.set(userId, socket.id);
    io.emit("user:online", userId);

    // ─── MESSAGING ───
    socket.on("message:send", async (data) => {
      // 1. Save message to DB via Prisma
      // 2. Broadcast to everyone in the conversation
      io.to(data.conversationId).emit("message:receive", {
        id: "...",
        content: data.content,
        senderId: userId,
        senderName: socket.data.userName,
        conversationId: data.conversationId,
        createdAt: new Date().toISOString(),
      });
    });

    // ─── ROOMS (conversations) ───
    socket.on("conversation:join", (conversationId) => {
      socket.join(conversationId);
    });

    socket.on("conversation:leave", (conversationId) => {
      socket.leave(conversationId);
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

    // ─── DISCONNECT ───
    socket.on("disconnect", () => {
      onlineUsers.delete(userId);
      io.emit("user:offline", userId);
    });
  });

  httpServer.listen(port, () => {
    console.log(`> Ready on http://${hostname}:${port}`);
  });
});
```

**Why a custom server instead of an API route?**

API routes in Next.js are **stateless** — they run, return a response, and die. They can't maintain a persistent WebSocket connection. A custom server stays alive and keeps all socket connections open.

**Why `onlineUsers` Map?**

To track who's online. When User A opens the app, their `userId` and `socketId` are stored. When User B wants to know if User A is online, we check the Map. When User A disconnects, we remove them and broadcast `user:offline`.

**Why Rooms?**

Rooms are Socket.io's way of grouping connections. Instead of:
```ts
// Without rooms: manually find every user in the conversation and send to each
const members = await getConversationMembers(conversationId);
members.forEach(member => {
  const socketId = onlineUsers.get(member.userId);
  if (socketId) io.to(socketId).emit("message:receive", message);
});
```

With rooms:
```ts
// With rooms: one line
io.to(conversationId).emit("message:receive", message);
```

When a user opens a conversation, they `join` the room. Socket.io tracks who's in which room. Broadcasting to a room sends to everyone in it.

**Why `socket.to()` vs `io.to()` for typing?**

```ts
// socket.to() → sends to everyone in the room EXCEPT the sender
socket.to(conversationId).emit("user:typing", ...);

// io.to() → sends to everyone in the room INCLUDING the sender
io.to(conversationId).emit("message:receive", ...);
```

For typing: you don't want to see "You are typing..." on your own screen.
For messages: you DO want to see your own message appear (confirms it was sent).

### Step 4: Create Client-Side Socket Instance

```ts
// lib/socket.ts
"use client";
import { io, Socket } from "socket.io-client";

// Types are reversed on the client:
// Client LISTENS to ServerToClientEvents
// Client EMITS ClientToServerEvents
const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io({
  autoConnect: false,  // don't connect until user is logged in
});

export default socket;
```

**Why `autoConnect: false`?**

By default, `io()` connects immediately when the module loads. But:
- The user might not be logged in yet
- We need to attach the user's session/token first
- We want to control WHEN the connection happens

So we disable auto-connect and manually call `socket.connect()` after login.

**Why types are reversed?**

On the server: `Server<ClientToServerEvents, ServerToClientEvents>`
- Server LISTENS to `ClientToServerEvents` (what clients send)
- Server EMITS `ServerToClientEvents` (what clients hear)

On the client: `Socket<ServerToClientEvents, ClientToServerEvents>`
- Client LISTENS to `ServerToClientEvents` (what server sends)
- Client EMITS `ClientToServerEvents` (what server hears)

Same two interfaces, swapped positions.

### Step 5: Update package.json Scripts

```json
{
  "scripts": {
    "dev": "npx tsx server.ts",
    "build": "next build",
    "start": "NODE_ENV=production node server.js"
  }
}
```

**Why `npx tsx` instead of `node`?**

`server.ts` is TypeScript. Node.js can't run TypeScript directly. `tsx` is a TypeScript executor that compiles and runs on the fly — perfect for development.

**Why this replaces `next dev`?**

`next dev` starts Next.js's built-in server. But we need OUR custom server that has Socket.io attached. Our `server.ts` starts Next.js internally (`const app = next(...)`) so we get both Next.js + Socket.io from one command.

### Step 6: Use in a React Component

```tsx
// app/chat/page.tsx
"use client";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import socket from "@/lib/socket";

export default function ChatPage() {
  const { data: session } = useSession();
  const [messages, setMessages] = useState([]);

  useEffect(() => {
    if (!session?.user) return;

    // Connect and authenticate
    socket.connect();

    // Listen for incoming messages
    socket.on("message:receive", (message) => {
      setMessages(prev => [...prev, message]);
    });

    // Cleanup on unmount
    return () => {
      socket.off("message:receive");
      socket.disconnect();
    };
  }, [session]);

  function sendMessage(content: string) {
    socket.emit("message:send", {
      content,
      conversationId: "current-conversation-id",
    });
  }

  return <div>...</div>;
}
```

**Why connect in `useEffect`?**

`useEffect` runs AFTER the component mounts in the browser. Socket.io is a browser-only library — it can't run during server-side rendering. The `useEffect` ensures we only connect client-side.

**Why return a cleanup function?**

```ts
return () => {
  socket.off("message:receive");
  socket.disconnect();
};
```

When the user navigates away from the chat page, React unmounts the component. Without cleanup:
- Old event listeners stack up (memory leak)
- Messages arrive but nobody's listening (wasted resources)
- Multiple connections open (server overload)

The cleanup removes the listener and disconnects cleanly.

---

## How the Chat Flow Works End-to-End

```
 SATYAM opens /chat
    │
    ▼
 socket.connect() → WebSocket connection established
    │
    ▼
 Server: onlineUsers.set("satyam-id", socketId)
 Server: io.emit("user:online", "satyam-id")
    │
    ▼
 ALL connected clients receive "user:online" → Satyam's dot turns green
    │
    ═══════════════════════════════════════════
    │
 SATYAM opens a conversation with SHUBH
    │
    ▼
 socket.emit("conversation:join", "conv-123")
    │
    ▼
 Server: socket.join("conv-123") → Satyam is now in room "conv-123"
    │
    ═══════════════════════════════════════════
    │
 SATYAM starts typing
    │
    ▼
 socket.emit("typing:start", "conv-123")
    │
    ▼
 Server: socket.to("conv-123").emit("user:typing", { userId: "satyam-id", ... })
    │
    ▼
 SHUBH's screen: "Satyam is typing..."
    │
    ═══════════════════════════════════════════
    │
 SATYAM sends "Hey Shubh!"
    │
    ▼
 socket.emit("message:send", { content: "Hey Shubh!", conversationId: "conv-123" })
    │
    ▼
 Server:
    1. Saves message to MongoDB via Prisma
    2. Updates conversation.lastMessage
    3. io.to("conv-123").emit("message:receive", { ...fullMessage })
    │
    ▼
 BOTH Satyam and Shubh see the message appear instantly
    │
    ═══════════════════════════════════════════
    │
 SATYAM closes the tab
    │
    ▼
 Server: "disconnect" event fires
    1. onlineUsers.delete("satyam-id")
    2. io.emit("user:offline", "satyam-id")
    │
    ▼
 SHUBH's screen: Satyam's dot turns grey, "last seen just now"
```

---

## Socket Events Reference for LetsChat

### Server → Client (browser listens)

| Event | Payload | When it fires |
|---|---|---|
| `message:receive` | `{ id, content, senderId, senderName, conversationId, createdAt }` | Someone sends a message in a conversation you're in |
| `user:online` | `userId` | A user connects |
| `user:offline` | `userId` | A user disconnects |
| `user:typing` | `{ userId, conversationId }` | Someone starts typing in your conversation |
| `user:stop-typing` | `{ userId, conversationId }` | Someone stops typing |

### Client → Server (browser sends)

| Event | Payload | What it does |
|---|---|---|
| `message:send` | `{ content, conversationId }` | Send a message (server saves to DB + broadcasts) |
| `conversation:join` | `conversationId` | Join a room to receive messages from that conversation |
| `conversation:leave` | `conversationId` | Leave a room (stop receiving messages) |
| `typing:start` | `conversationId` | Tell others you're typing |
| `typing:stop` | `conversationId` | Tell others you stopped typing |

---

## Important: Deployment Limitation

**Socket.io does NOT work on Vercel.** Vercel uses serverless functions that can't maintain persistent WebSocket connections. You'll need to deploy on:
- **Railway** — easiest, supports WebSockets
- **Render** — free tier available
- **DigitalOcean / AWS EC2** — full control
- **Fly.io** — good for real-time apps

This is a trade-off of using a custom server — you lose Vercel's serverless optimizations but gain real-time capabilities.
