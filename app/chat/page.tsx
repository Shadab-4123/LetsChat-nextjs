"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import ChatSidebar from "@/components/chat/ChatSidebar";
import ChatPanel from "@/components/chat/ChatPanel";
import CreateGroupDialog from "@/components/chat/CreateGroupDialog";
import type { ChatUser, GroupConversation } from "@/components/chat/ChatSidebar";
import socket from "@/lib/socket";

export type ChatTarget =
  | { type: "direct"; user: ChatUser }
  | { type: "group"; group: GroupConversation; conversationId: string };

export default function ChatPage() {
  const router = useRouter();
  const { data: session, status } = useSession();
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);

  // ─── Two separate data sources for online status ─────────────────
  // We keep user data and online IDs as SEPARATE state to avoid a race
  // condition. Both Layer 1 (fetch) and Layer 2 (socket) fire at the same
  // time when the page loads. If the socket event arrives before the fetch
  // completes, updating users[] directly would map over an empty array and
  // do nothing. By keeping them separate, it doesn't matter which finishes
  // first — they're merged at render time via useMemo below.
  const [rawUsers, setRawUsers] = useState<ChatUser[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState<string | null>(null);

  // Group conversations
  const [groups, setGroups] = useState<GroupConversation[]>([]);
  const [showCreateGroup, setShowCreateGroup] = useState(false);

  // Redirect to login if not authenticated
  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/login");
    }
  }, [status, router]);

  // ─── ONLINE STATUS: Layer 1 (Initial Load from DB) ────────────────
  // Called ONCE when the page mounts. Fetches all users from GET /api/users.
  // The isOnline field comes from the database — server.ts keeps it in sync
  // by writing isOnline: true/false whenever a socket connects/disconnects.
  //
  // This gives us a SNAPSHOT of who was online at the time of the request.
  // After this, Layer 2 (socket events below) takes over for live updates.
  useEffect(() => {
    if (status !== "authenticated") return;

    async function fetchUsers() {
      try {
        const res = await fetch("/api/users");
        if (!res.ok) throw new Error("Failed to fetch users");
        const data: ChatUser[] = await res.json();
        setRawUsers(data);

        // Seed onlineUserIds from the DB snapshot. Layer 2 will overwrite
        // this with the authoritative list from the socket server shortly.
        setOnlineUserIds(new Set(data.filter((u) => u.isOnline).map((u) => u.id)));
      } catch (err) {
        setUsersError(
          err instanceof Error ? err.message : "Failed to load users"
        );
      } finally {
        setUsersLoading(false);
      }
    }

    fetchUsers();
  }, [status]);

  // ─── Fetch group conversations ────────────────────────────────────
  useEffect(() => {
    if (status !== "authenticated") return;

    async function fetchGroups() {
      try {
        const res = await fetch("/api/conversations/groups");
        if (!res.ok) throw new Error("Failed to fetch groups");
        const data = await res.json();
        setGroups(data);
      } catch (err) {
        console.error("Failed to fetch groups:", err);
      }
    }

    fetchGroups();
  }, [status]);

  // ─── ONLINE STATUS: Layer 2 (Real-time Socket Events) ─────────────
  // After the initial DB fetch, this socket connection handles LIVE updates.
  //
  // Flow when another user (e.g. Alice) comes online:
  //   1. Alice's client calls socket.connect() with auth (see below)
  //   2. server.ts receives the connection, adds Alice to onlineUsers map
  //   3. server.ts broadcasts: io.emit("user:online", aliceId)
  //   4. THIS listener fires on every connected client
  //   5. We add Alice's ID to onlineUserIds Set
  //   6. useMemo merges it with rawUsers → isOnline becomes true
  //   7. React re-renders → green dot appears next to Alice in sidebar
  //
  // Same flow in reverse when Alice disconnects → "user:offline" fires.
  //
  // These events update onlineUserIds (a Set), NOT rawUsers (the array).
  // This way it doesn't matter if the fetch hasn't completed yet — when
  // it does, useMemo will merge both data sources correctly.
  useEffect(() => {
    if (status !== "authenticated" || !session?.user?.id) return;

    // Pass auth data so server.ts can identify this user on connection.
    // server.ts reads this from socket.handshake.auth (see server.ts STEP 1).
    // Without this, the server rejects the socket immediately.
    socket.auth = {
      userId: session.user.id,
      userName: session.user.name,
    };
    socket.connect();

    // Received ONCE right after connecting — server sends the AUTHORITATIVE
    // list of currently online userIds from its in-memory map (server.ts STEP 2d).
    // This REPLACES whatever Layer 1 seeded, because the server's in-memory
    // map is the source of truth (DB might be slightly behind).
    socket.on("users:online-list", (userIds) => {
      console.log("[Socket] users:online-list received:", userIds);
      setOnlineUserIds(new Set(userIds));
    });

    // When another user comes online → add to Set
    socket.on("user:online", (userId) => {
      console.log("[Socket] user:online received:", userId);
      setOnlineUserIds((prev) => new Set(prev).add(userId));
    });

    // When another user goes offline → remove from Set
    socket.on("user:offline", (userId) => {
      console.log("[Socket] user:offline received:", userId);
      setOnlineUserIds((prev) => {
        const next = new Set(prev);
        next.delete(userId);
        return next;
      });
    });

    // Cleanup: remove listeners and disconnect when leaving the page
    return () => {
      socket.off("users:online-list");
      socket.off("user:online");
      socket.off("user:offline");
      socket.disconnect();
    };
  }, [status, session?.user?.id, session?.user?.name]);

  // ─── MERGE: Combine rawUsers + onlineUserIds ──────────────────────
  // This is where the two data sources come together. rawUsers has the
  // user profiles (name, email, avatar, etc.) and onlineUserIds has the
  // real-time presence. We merge them so each user object has the correct
  // isOnline value, regardless of which data source loaded first.
  const users = useMemo(
    () =>
      rawUsers.map((u) => ({
        ...u,
        isOnline: onlineUserIds.has(u.id),
      })),
    [rawUsers, onlineUserIds]
  );

  // ─── Selection handlers (mutually exclusive) ──────────────────────
  const handleSelectUser = useCallback((userId: string) => {
    setSelectedUserId(userId);
    setSelectedGroupId(null);
  }, []);

  const handleSelectGroup = useCallback((groupId: string) => {
    setSelectedGroupId(groupId);
    setSelectedUserId(null);
  }, []);

  // ─── Compute ChatTarget from selection state ──────────────────────
  const chatTarget: ChatTarget | null = useMemo(() => {
    if (selectedUserId) {
      const user = users.find((u) => u.id === selectedUserId);
      return user ? { type: "direct", user } : null;
    }
    if (selectedGroupId) {
      const group = groups.find((g) => g.id === selectedGroupId);
      return group ? { type: "group", group, conversationId: group.id } : null;
    }
    return null;
  }, [selectedUserId, selectedGroupId, users, groups]);

  const hasSelection = selectedUserId !== null || selectedGroupId !== null;

  // Show loading while session is being fetched
  if (status === "loading") {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="text-muted-foreground text-sm">Loading...</div>
      </div>
    );
  }

  // Don't render chat if not authenticated (redirect is in progress)
  if (status === "unauthenticated" || !session?.user) {
    return null;
  }

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-screen overflow-hidden">
        {/* Left Sidebar - User/Conversation List */}
        <aside className="w-80 shrink-0 hidden md:block">
          <ChatSidebar
            users={users}
            groups={groups}
            loading={usersLoading}
            error={usersError}
            selectedUserId={selectedUserId}
            selectedGroupId={selectedGroupId}
            onSelectUser={handleSelectUser}
            onSelectGroup={handleSelectGroup}
            onCreateGroupClick={() => setShowCreateGroup(true)}
            currentUser={session.user}
          />
        </aside>

        {/* Mobile sidebar — shown when nothing is selected */}
        <aside className="w-full md:hidden">
          {!hasSelection && (
            <ChatSidebar
              users={users}
              groups={groups}
              loading={usersLoading}
              error={usersError}
              selectedUserId={selectedUserId}
              selectedGroupId={selectedGroupId}
              onSelectUser={handleSelectUser}
              onSelectGroup={handleSelectGroup}
              onCreateGroupClick={() => setShowCreateGroup(true)}
              currentUser={session.user}
            />
          )}
        </aside>

        {/* Right Panel - Chat Messages */}
        <main
          className={`flex-1 min-h-0 ${
            !hasSelection ? "hidden md:flex" : "flex"
          }`}
        >
          <div className="flex-1 h-full min-h-0">
            <ChatPanel chatTarget={chatTarget} currentUserId={session.user.id} />
          </div>
        </main>
      </div>

      {/* Create Group Dialog */}
      <CreateGroupDialog
        open={showCreateGroup}
        onOpenChange={setShowCreateGroup}
        users={users}
        currentUserId={session.user.id}
        onGroupCreated={(newGroup) => {
          setGroups((prev) => [newGroup, ...prev]);
          setSelectedGroupId(newGroup.id);
          setSelectedUserId(null);
        }}
      />
    </TooltipProvider>
  );
}
