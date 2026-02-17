"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Checkbox } from "@/components/ui/checkbox";
import { Search, Loader2, ArrowLeft } from "lucide-react";
import type { ChatUser, GroupConversation } from "@/components/chat/ChatSidebar";

type CreateGroupDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  users: ChatUser[];
  currentUserId: string;
  onGroupCreated: (group: GroupConversation) => void;
};

export default function CreateGroupDialog({
  open,
  onOpenChange,
  users,
  currentUserId,
  onGroupCreated,
}: CreateGroupDialogProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(
    new Set()
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [groupName, setGroupName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const filteredUsers = users.filter((user) =>
    user.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  function getInitials(name: string) {
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  }

  function handleToggleUser(userId: string) {
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) {
        next.delete(userId);
      } else {
        next.add(userId);
      }
      return next;
    });
  }

  function handleClose(isOpen: boolean) {
    if (!isOpen) {
      // Reset all state when dialog closes
      setStep(1);
      setSelectedUserIds(new Set());
      setSearchQuery("");
      setGroupName("");
      setNameError(null);
      setIsCreating(false);
    }
    onOpenChange(isOpen);
  }

  async function handleCreateGroup() {
    if (!groupName.trim()) return;

    setIsCreating(true);
    setNameError(null);

    try {
      const res = await fetch("/api/conversations/group", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: groupName.trim(),
          memberIds: Array.from(selectedUserIds),
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        if (res.status === 409) {
          setNameError(data.error);
          return;
        }
        throw new Error(data.error || "Failed to create group");
      }

      const group = await res.json();
      onGroupCreated(group);
      handleClose(false);
    } catch (err) {
      setNameError(
        err instanceof Error ? err.message : "Something went wrong"
      );
    } finally {
      setIsCreating(false);
    }
  }

  const selectedNames = users
    .filter((u) => selectedUserIds.has(u.id))
    .map((u) => u.name);

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        {step === 1 ? (
          <>
            <DialogHeader>
              <DialogTitle>Create Group</DialogTitle>
              <DialogDescription>
                Select at least 2 people to create a group chat.
              </DialogDescription>
            </DialogHeader>

            {/* Search */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search people..."
                className="pl-9"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            {/* User List */}
            <ScrollArea className="h-64">
              <div className="space-y-1">
                {filteredUsers.length === 0 ? (
                  <div className="flex items-center justify-center py-8 text-muted-foreground">
                    <p className="text-sm">No users found</p>
                  </div>
                ) : (
                  filteredUsers.map((user) => (
                    <button
                      key={user.id}
                      type="button"
                      onClick={() => handleToggleUser(user.id)}
                      className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-accent"
                    >
                      <Checkbox
                        checked={selectedUserIds.has(user.id)}
                        onCheckedChange={() => handleToggleUser(user.id)}
                        onClick={(e) => e.stopPropagation()}
                      />
                      <div className="relative shrink-0">
                        <Avatar className="h-8 w-8">
                          <AvatarFallback className="bg-primary/10 text-primary text-xs font-medium">
                            {getInitials(user.name)}
                          </AvatarFallback>
                        </Avatar>
                        {user.isOnline && (
                          <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-background bg-green-500" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <span className="text-sm font-medium truncate block">
                          {user.name}
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </ScrollArea>

            {/* Footer */}
            <DialogFooter className="flex-row justify-between sm:justify-between">
              <p className="text-sm text-muted-foreground self-center">
                {selectedUserIds.size} selected
              </p>
              <Button
                onClick={() => {
                  setSearchQuery("");
                  setStep(2);
                }}
                disabled={selectedUserIds.size < 2}
              >
                Next
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Name your group</DialogTitle>
              <DialogDescription>
                Members: {selectedNames.join(", ")}
              </DialogDescription>
            </DialogHeader>

            {/* Group Name Input */}
            <div className="space-y-2">
              <Input
                placeholder="Enter group name..."
                value={groupName}
                onChange={(e) => {
                  setGroupName(e.target.value);
                  setNameError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && groupName.trim() && !isCreating) {
                    e.preventDefault();
                    handleCreateGroup();
                  }
                }}
                autoFocus
              />
              {nameError && (
                <p className="text-sm text-destructive">{nameError}</p>
              )}
            </div>

            {/* Footer */}
            <DialogFooter className="flex-row justify-between sm:justify-between">
              <Button
                variant="outline"
                onClick={() => {
                  setStep(1);
                  setNameError(null);
                }}
                disabled={isCreating}
              >
                <ArrowLeft className="h-4 w-4 mr-1" />
                Back
              </Button>
              <Button
                onClick={handleCreateGroup}
                disabled={!groupName.trim() || isCreating}
              >
                {isCreating ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Creating...
                  </>
                ) : (
                  "Create Group"
                )}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
