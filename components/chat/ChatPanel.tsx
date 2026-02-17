"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  SendHorizontal,
  Paperclip,
  Smile,
  ImageIcon,
  MessageCircle,
  Loader2,
  X,
  Sun,
  Moon,
  Users,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useTheme } from "next-themes";
import EmojiPicker, { EmojiClickData, Theme } from "emoji-picker-react";
import { cn } from "@/lib/utils";
import socket from "@/lib/socket";
import type { ChatTarget } from "@/app/chat/page";

// Message type matching what the API and socket server return
type Message = {
  id: string;
  content: string;
  type: string;
  senderId: string;
  sender: { id: string; name: string; avatar: string | null };
  conversationId: string;
  createdAt: string;
  status?: "sending" | "sent" | "failed";
};

type ChatPanelProps = {
  chatTarget: ChatTarget | null;
  currentUserId: string;
};

export default function ChatPanel({ chatTarget, currentUserId }: ChatPanelProps) {
  const { theme, setTheme } = useTheme();
  const [messageInput, setMessageInput] = useState("");
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);

  // Ref for the messages container to handle scrolling
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  // Image upload
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);

  // Image lightbox
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  // Emoji picker
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const emojiPickerRef = useRef<HTMLDivElement>(null);

  // Track the previous conversation ID for cleanup
  const prevConversationIdRef = useRef<string | null>(null);

  // Derive a stable target identifier to use as effect dependency.
  // This prevents re-triggering when online status changes cause the users
  // array to get a new reference (which would change chatTarget).
  const targetId = chatTarget?.type === "direct"
    ? chatTarget.user.id
    : chatTarget?.type === "group"
      ? chatTarget.conversationId
      : null;

  const isGroup = chatTarget?.type === "group";

  // ─── Effect 1: When target changes → find/create conversation, fetch messages, join room ───
  useEffect(() => {
    if (!chatTarget || !targetId) return;

    // Cleanup: leave the previous conversation room
    if (prevConversationIdRef.current) {
      socket.emit("conversation:leave", prevConversationIdRef.current);
    }

    // Reset state for new chat
    setMessages([]);
    setConversationId(null);
    setHasMore(false);
    setNextCursor(null);
    setIsLoadingMessages(true);

    let cancelled = false;

    async function initConversation() {
      try {
        let convId: string;

        if (chatTarget!.type === "direct") {
          // Find or create direct conversation
          const convRes = await fetch("/api/conversations", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ participantId: chatTarget!.user.id }),
          });

          if (!convRes.ok) throw new Error("Failed to create conversation");
          const conv = await convRes.json();
          convId = conv.id;
        } else {
          // Group: conversation already exists
          convId = chatTarget!.conversationId;
        }

        if (cancelled) return;

        setConversationId(convId);
        prevConversationIdRef.current = convId;

        // Fetch latest messages
        const msgRes = await fetch(`/api/conversations/${convId}/messages`);
        if (!msgRes.ok) throw new Error("Failed to fetch messages");
        const data = await msgRes.json();

        if (cancelled) return;

        setMessages(data.messages);
        setHasMore(data.hasMore);
        setNextCursor(data.nextCursor);

        // Join socket room for real-time messages
        socket.emit("conversation:join", convId);
      } catch (err) {
        console.error("Failed to init conversation:", err);
      } finally {
        if (!cancelled) setIsLoadingMessages(false);
      }
    }

    initConversation();

    // Cleanup if target changes before the fetch completes
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetId]);

  // ─── Effect 2: Listen for incoming messages via socket ───
  // 
  // IMPORTANT: Understanding useEffect + socket.on() pattern
  // 
  // This useEffect runs ONCE when conversationId changes (or on mount).
  // Inside it, socket.on() REGISTERS a persistent event listener on the socket object.
  // 
  // Key points:
  // 1. The socket object is a singleton (imported from @/lib/socket.ts) that persists
  //    across React re-renders, so the listener stays attached even after the effect finishes.
  // 2. socket.on() registers the callback ONCE, but the socket.io library keeps it active
  //    and calls handleReceive() EVERY TIME the server emits "message:receive".
  // 3. The effect doesn't need to run again for each message - the listener handles all
  //    incoming messages automatically.
  // 4. Cleanup (socket.off) removes the listener when conversationId changes or component
  //    unmounts, preventing memory leaks and handling conversation switches correctly.
  //
  // Analogy: useEffect = installing a doorbell (runs once), socket.on() = wiring it
  // (registration happens once), server emits = button presses (many times), 
  // handleReceive = bell ringing (fires each time).
  //
  useEffect(() => {
    if (!conversationId) return;

    function handleReceive(message: Message) {
      // Only add if it belongs to the currently open conversation
      if (message.conversationId !== conversationId) return;

      setMessages((prev) => {
        // Check if this is a server confirmation of our optimistic message.
        // If we find a "sending" message with the same content from us, replace it.
        const optimisticIndex = prev.findIndex(
          (m) =>
            m.status === "sending" &&
            m.senderId === message.senderId &&
            m.content === message.content
        );

        if (optimisticIndex !== -1) {
          const updated = [...prev];
          updated[optimisticIndex] = { ...message, status: "sent" };
          return updated;
        }

        // Otherwise it's a new message from someone else (or a message we didn't
        // optimistically add). Append it.
        return [...prev, { ...message, status: "sent" }];
      });
    }

    socket.on("message:receive", handleReceive);
    return () => {
      socket.off("message:receive", handleReceive);
    };
  }, [conversationId]);

  // ─── Effect 3: Auto-scroll to bottom when messages change ───
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // ─── Load older messages (scroll-up pagination) ───
  const loadOlderMessages = useCallback(async () => {
    if (!conversationId || !hasMore || isLoadingMore || !nextCursor) return;

    setIsLoadingMore(true);
    try {
      const res = await fetch(
        `/api/conversations/${conversationId}/messages?cursor=${nextCursor}&limit=50`
      );
      if (!res.ok) throw new Error("Failed to load more messages");
      const data = await res.json();

      // Prepend older messages
      setMessages((prev) => [...data.messages, ...prev]);
      setHasMore(data.hasMore);
      setNextCursor(data.nextCursor);
    } catch (err) {
      console.error("Failed to load older messages:", err);
    } finally {
      setIsLoadingMore(false);
    }
  }, [conversationId, hasMore, isLoadingMore, nextCursor]);

  // ─── Effect 4: IntersectionObserver for scroll-up pagination ───
  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !isLoadingMore) {
          loadOlderMessages();
        }
      },
      { threshold: 0.1 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, isLoadingMore, loadOlderMessages]);

  // ─── Effect 5: Close emoji picker when clicking outside ───
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        emojiPickerRef.current &&
        !emojiPickerRef.current.contains(e.target as Node)
      ) {
        setShowEmojiPicker(false);
      }
    }

    if (showEmojiPicker) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showEmojiPicker]);

  function handleEmojiClick(emojiData: EmojiClickData) {
    setMessageInput((prev) => prev + emojiData.emoji);
  }

  // ─── Image Upload Flow ───
  // 
  // HOW IMAGES WORK WITH SOCKETS:
  // 
  // Images use a TWO-STEP process (not sending binary data through socket):
  // 
  // STEP 1: HTTP Upload (lines 307-318)
  //   - File is uploaded via HTTP POST to /api/upload
  //   - Server saves file to disk (public/uploads/)
  //   - Server returns URL like "/uploads/1234567890-abc123.png"
  //   - Why HTTP? Better for large files, progress tracking, error handling
  // 
  // STEP 2: Socket Broadcast (line 326)
  //   - Only the URL (string) is sent via socket, NOT the file itself
  //   - socket.emit("message:send", { content: url, type: "image" })
  //   - Server saves to DB and broadcasts to room via "message:receive"
  //   - All clients receive it through the SAME handleReceive() function
  //   - UI checks msg.type === "image" and renders <img> instead of <p>
  // 
  // RECEIVING IMAGES:
  //   - When someone else sends an image, you receive it via socket
  //   - Same "message:receive" event handler (line 183)
  //   - The message has type: "image" and content: "/uploads/..."
  //   - UI automatically renders it as an image (line 517-524)
  //
  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !conversationId) return;

    // Reset the input so the same file can be re-selected
    e.target.value = "";

    // Optimistically add image message with a local preview URL
    const localPreviewUrl = URL.createObjectURL(file);
    const optimisticId = `temp-${Date.now()}`;
    const optimisticMessage: Message = {
      id: optimisticId,
      content: localPreviewUrl,
      type: "image",
      senderId: currentUserId,
      sender: { id: currentUserId, name: "You", avatar: null },
      conversationId,
      createdAt: new Date().toISOString(),
      status: "sending",
    };

    setMessages((prev) => [...prev, optimisticMessage]);
    setIsUploading(true);

    try {
      // STEP 1: Upload the file via HTTP
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/upload", { method: "POST", body: formData });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Upload failed");
      }

      const { url } = await res.json();

      // Update the optimistic message content to the real URL
      setMessages((prev) =>
        prev.map((m) => (m.id === optimisticId ? { ...m, content: url } : m))
      );

      // STEP 2: Send the URL via socket (not the file itself!)
      socket.emit("message:send", { conversationId, content: url, type: "image" });
    } catch (err) {
      console.error("Image upload failed:", err);
      // Mark as failed
      setMessages((prev) =>
        prev.map((m) =>
          m.id === optimisticId ? { ...m, status: "failed" } : m
        )
      );
    } finally {
      setIsUploading(false);
      URL.revokeObjectURL(localPreviewUrl);
    }
  }

  // No target selected — show empty state
  if (!chatTarget) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-muted/30">
        <div className="flex flex-col items-center text-center px-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 mb-4">
            <MessageCircle className="h-8 w-8 text-primary" />
          </div>
          <h2 className="text-xl font-semibold mb-2">Welcome to LetsChat</h2>
          <p className="text-muted-foreground text-sm max-w-sm">
            Select a conversation from the sidebar to start chatting.
            Your messages are private and secure.
          </p>
        </div>
      </div>
    );
  }

  function getInitials(name: string) {
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  }

  function formatTime(dateStr: string) {
    const date = new Date(dateStr);
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  function handleSendMessage() {
    if (!messageInput.trim() || !conversationId) return;

    const content = messageInput.trim();

    // 1. Optimistically add the message to local state
    const optimisticMessage: Message = {
      id: `temp-${Date.now()}`,
      content,
      type: "text",
      senderId: currentUserId,
      sender: { id: currentUserId, name: "You", avatar: null },
      conversationId,
      createdAt: new Date().toISOString(),
      status: "sending",
    };

    setMessages((prev) => [...prev, optimisticMessage]);
    setMessageInput("");

    // 2. Emit via socket — server will save to DB and broadcast back
    socket.emit("message:send", { conversationId, content });
  }

  // Derive display values from chatTarget
  const headerName = chatTarget.type === "direct"
    ? chatTarget.user.name
    : chatTarget.group.name;

  const headerSubtext = chatTarget.type === "direct"
    ? (chatTarget.user.isOnline ? "Online" : "Offline")
    : `${chatTarget.group.members.length} members`;

  const headerInitials = chatTarget.type === "direct"
    ? getInitials(chatTarget.user.name)
    : chatTarget.group.name.slice(0, 2).toUpperCase();

  const showOnlineIndicator = chatTarget.type === "direct" && chatTarget.user.isOnline;

  const emptyStateText = chatTarget.type === "direct"
    ? `No messages yet. Say hi to ${chatTarget.user.name}!`
    : `No messages yet in ${chatTarget.group.name}. Start the conversation!`;

  return (
    <div className="flex h-full flex-col">
      {/* Chat Header */}
      <div className="flex items-center justify-between border-b px-4 py-3 bg-background">
        <div className="flex items-center gap-3">
          <div className="relative">
            <Avatar className="h-10 w-10">
              <AvatarFallback className="bg-primary/10 text-primary text-sm font-medium">
                {headerInitials}
              </AvatarFallback>
            </Avatar>
            {showOnlineIndicator && (
              <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-background bg-green-500" />
            )}
          </div>
          <div>
            <h2 className="font-semibold text-sm">{headerName}</h2>
            <p className="text-xs text-muted-foreground">
              {headerSubtext}
            </p>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-10">
          {isGroup && (
            <div className="flex">
              <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline" size="sm" className="text-xs font-medium gap-1.5 border-primary/30 text-primary hover:bg-primary/10 hover:text-primary">
                  <Users className="h-3.5 w-3.5" />
                  View members
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-sm">
                <DialogHeader>
                  <DialogTitle>Group Members</DialogTitle>
                </DialogHeader>
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {chatTarget.type === "group" &&
                    chatTarget.group.members.map((member) => (
                      <div
                        key={member.user.id}
                        className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-muted/50"
                      >
                        <div className="relative">
                          <Avatar className="h-9 w-9">
                            <AvatarFallback className="bg-primary/10 text-primary text-xs font-medium">
                              {getInitials(member.user.name)}
                            </AvatarFallback>
                          </Avatar>
                          {member.user.isOnline && (
                            <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-background bg-green-500" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">
                            {member.user.name}
                            {member.user.id === currentUserId && (
                              <span className="text-xs text-muted-foreground ml-1">(You)</span>
                            )}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {member.role === "admin" ? "Admin" : "Member"}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "text-xs",
                            member.user.isOnline
                              ? "text-green-500"
                              : "text-muted-foreground"
                          )}
                        >
                          {member.user.isOnline ? "Online" : "Offline"}
                        </span>
                      </div>
                    ))}
                </div>
              </DialogContent>
            </Dialog>
              </div>
          )}
          <div>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              >
                <Sun className="h-4 w-4 text-muted-foreground dark:hidden" />
                <Moon className="h-4 w-4 text-muted-foreground hidden dark:block" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Toggle theme</TooltipContent>
          </Tooltip>
          </div>
        </div>
      </div>

      {/* Messages Area */}
      <ScrollArea className="flex-1 min-h-0 px-4" ref={scrollAreaRef}>
        <div className="py-4 space-y-1">
          {/* Load more trigger — when this becomes visible, load older messages */}
          {hasMore && (
            <div ref={loadMoreRef} className="flex justify-center py-2">
              {isLoadingMore && (
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              )}
            </div>
          )}

          {/* Loading state */}
          {isLoadingMessages && (
            <div className="flex items-center justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          )}

          {/* Empty state — first time chatting */}
          {!isLoadingMessages && messages.length === 0 && (
            <div className="flex items-center justify-center py-10">
              <p className="text-sm text-muted-foreground">
                {emptyStateText}
              </p>
            </div>
          )}

          {/* Messages */}
          {messages.map((msg) => {
            const isCurrentUser = msg.senderId === currentUserId;
            const isImage =
              msg.type === "image" ||
              /^\/uploads\/.+\.(png|jpe?g|gif|webp|svg)$/i.test(msg.content);

            return (
              <div
                key={msg.id}
                className={cn(
                  "flex mb-1",
                  isCurrentUser ? "justify-end" : "justify-start"
                )}
              >
                <div
                  className={cn(
                    "max-w-[70%] rounded-2xl",
                    isImage ? "p-1" : "px-4 py-2",
                    isCurrentUser
                      ? "bg-primary text-primary-foreground rounded-br-md"
                      : "bg-muted rounded-bl-md",
                    msg.status === "sending" && "opacity-70"
                  )}
                >
                  {/* Sender name for group chats (non-current user only) */}
                  {isGroup && !isCurrentUser && (
                    <p className="text-xs font-semibold text-primary mb-1">
                      {msg.sender.name}
                    </p>
                  )}

                  {isImage ? (
                    <img
                      src={msg.content}
                      alt="Shared image"
                      className="rounded-xl max-w-full max-h-64 object-contain cursor-pointer"
                      loading="lazy"
                      onClick={() => setLightboxSrc(msg.content)}
                    />
                  ) : (
                    <p className="text-sm leading-relaxed">{msg.content}</p>
                  )}
                  <div
                    className={cn(
                      "flex items-center gap-1 mt-1",
                      isImage ? "px-2 pb-1" : "",
                      isCurrentUser ? "justify-end" : "justify-start"
                    )}
                  >
                    <span
                      className={cn(
                        "text-[10px]",
                        isCurrentUser
                          ? "text-primary-foreground/60"
                          : "text-muted-foreground"
                      )}
                    >
                      {formatTime(msg.createdAt)}
                    </span>
                    {isCurrentUser && (
                      <span className="text-[10px] text-primary-foreground/60">
                        {msg.status === "sending"
                          ? "..."
                          : msg.status === "failed"
                            ? "!"
                            : "✓"}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {/* Invisible div to scroll to */}
          <div ref={messagesEndRef} />
        </div>
      </ScrollArea>

      {/* Message Input */}
      <div className="border-t px-4 py-3 bg-background">
        <div className="flex items-center gap-2">


          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleImageUpload}
          />
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="shrink-0"
                disabled={isUploading || !conversationId}
                onClick={() => fileInputRef.current?.click()}
              >
                {isUploading ? (
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                ) : (
                  <ImageIcon className="h-5 w-5 text-muted-foreground" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>Send image</TooltipContent>
          </Tooltip>

          <Input
            placeholder="Type a message..."
            className="flex-1"
            value={messageInput}
            onChange={(e) => setMessageInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSendMessage();
              }
            }}
          />

          <div className="relative" ref={emojiPickerRef}>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="shrink-0"
                  onClick={() => setShowEmojiPicker((prev) => !prev)}
                >
                  <Smile className="h-5 w-5 text-muted-foreground" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Emoji</TooltipContent>
            </Tooltip>

            {showEmojiPicker && (
              <div className="absolute bottom-12 right-0 z-50">
                <EmojiPicker
                  onEmojiClick={handleEmojiClick}
                  theme={Theme.AUTO}
                  width={320}
                  height={400}
                />
              </div>
            )}
          </div>

          <Button
            size="icon"
            className="shrink-0"
            onClick={handleSendMessage}
            disabled={!messageInput.trim() || !conversationId}
          >
            <SendHorizontal className="h-5 w-5" />
          </Button>
        </div>
      </div>

      {/* Image Lightbox */}
      {lightboxSrc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80"
          onClick={() => setLightboxSrc(null)}
        >
          <button
            className="absolute top-4 right-4 rounded-full bg-white/10 p-2 text-white hover:bg-white/20 transition-colors"
            onClick={() => setLightboxSrc(null)}
          >
            <X className="h-6 w-6" />
          </button>
          <img
            src={lightboxSrc}
            alt="Full size image"
            className="max-h-[90vh] max-w-[90vw] rounded-lg object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
