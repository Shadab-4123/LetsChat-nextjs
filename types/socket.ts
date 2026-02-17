// ─── Events the SERVER sends TO the client ───
// Browser listens to these with socket.on(...)
export interface ServerToClientEvents {
  "message:receive": (message: {
    id: string;
    content: string;
    type: string;
    senderId: string;
    sender: { id: string; name: string; avatar: string | null };
    conversationId: string;
    createdAt: string;
  }) => void;

  "user:online": (userId: string) => void;
  "user:offline": (userId: string) => void;

  // Sent ONCE to a newly connected client with the list of all currently
  // online userIds. This lets the client immediately show correct green dots
  // without waiting for individual "user:online" events to trickle in.
  // (See server.ts STEP 2d, chat/page.tsx Layer 2)
  "users:online-list": (userIds: string[]) => void;
  "user:typing": (data: { userId: string; conversationId: string }) => void;
  "user:stop-typing": (data: {
    userId: string;
    conversationId: string;
  }) => void;
}

// ─── Events the CLIENT sends TO the server ───
// Browser emits these with socket.emit(...)
export interface ClientToServerEvents {
  "message:send": (data: {
    content: string;
    conversationId: string;
    type?: "text" | "image";
  }) => void;

  "conversation:join": (conversationId: string) => void;
  "conversation:leave": (conversationId: string) => void;
  "typing:start": (conversationId: string) => void;
  "typing:stop": (conversationId: string) => void;
}

// ─── Data attached to each socket connection ───
// Set during authentication, available as socket.data
export interface SocketData {
  userId: string;
  userName: string;
}
