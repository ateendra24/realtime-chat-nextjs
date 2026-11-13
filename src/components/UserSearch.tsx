"use client";
import React, { useState, useEffect, useRef, useCallback } from "react";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Search,
  UserX,
  Loader2,
  X,
  Check,
  MessageSquarePlus,
  UserPlus,
  Clock,
  Sparkles,
} from "lucide-react";

interface User {
  id: string;
  username: string;
  fullName?: string;
  email: string;
  avatarUrl?: string;
  isOnline?: boolean;
}

interface UserSearchProps {
  onUserSelect?: (user: User) => void;
  selectedUsers?: User[];
  placeholder?: string;
  showDirectChatOption?: boolean;
  onDirectChat?: (user: User) => void;
  inline?: boolean;
  autoFocus?: boolean;
}

const RECENT_SEARCHES_KEY = "chatflow_recent_user_searches";
const MAX_RECENT = 5;

function highlightMatch(text: string, query: string): React.ReactNode {
  if (!query.trim()) return text;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`(${escaped})`, "gi");
  const parts = text.split(regex);
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark key={idx} className="bg-primary/20 text-primary rounded-xs px-0.5 font-semibold">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

export function UserSearch({
  onUserSelect,
  selectedUsers = [],
  placeholder = "Search users...",
  showDirectChatOption = false,
  onDirectChat,
  inline = false,
  autoFocus = false,
}: UserSearchProps) {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [creatingChatFor, setCreatingChatFor] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [recentUsers, setRecentUsers] = useState<User[]>(() => {
    try {
      const stored = localStorage.getItem(RECENT_SEARCHES_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (autoFocus) {
      const timer = setTimeout(() => inputRef.current?.focus(), 50);
      return () => clearTimeout(timer);
    }
  }, [autoFocus]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setUsers([]);
      setLoading(false);
      setActiveIndex(-1);
      return;
    }

    const controller = new AbortController();
    setLoading(true);

    const debounceTimer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/users/search?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        const data = await response.json();
        const results: User[] = data.users || [];
        setUsers(results);
        setActiveIndex(results.length > 0 ? 0 : -1);
      } catch (error) {
        if ((error as Error)?.name !== "AbortError") {
          console.error("Error searching users:", error);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 250);

    return () => {
      clearTimeout(debounceTimer);
      controller.abort();
    };
  }, [query]);

  const saveRecentUser = useCallback((user: User) => {
    if (!showDirectChatOption) return;
    setRecentUsers((prev) => {
      const next = [user, ...prev.filter((u) => u.id !== user.id)].slice(0, MAX_RECENT);
      try {
        localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
      } catch {
        // noop
      }
      return next;
    });
  }, [showDirectChatOption]);

  const clearRecentUsers = () => {
    setRecentUsers([]);
    try {
      localStorage.removeItem(RECENT_SEARCHES_KEY);
    } catch {
      // noop
    }
  };

  const handleUserClick = useCallback(
    async (user: User) => {
      if (creatingChatFor) return;

      setCreatingChatFor(user.id);
      try {
        saveRecentUser(user);
        if (showDirectChatOption) {
          await onDirectChat?.(user);
        } else {
          onUserSelect?.(user);
        }
        setQuery("");
        setUsers([]);
        setActiveIndex(-1);
      } finally {
        setCreatingChatFor(null);
      }
    },
    [creatingChatFor, showDirectChatOption, onDirectChat, onUserSelect, saveRecentUser]
  );

  const isUserSelected = (userId: string) => {
    return selectedUsers.some((user) => user.id === userId);
  };

  const displayedList = query.trim().length >= 2 ? users : inline && showDirectChatOption && query.trim().length === 0 ? recentUsers : [];

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (displayedList.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % displayedList.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? displayedList.length - 1 : prev - 1));
    } else if (e.key === "Enter" && activeIndex >= 0 && displayedList[activeIndex]) {
      e.preventDefault();
      handleUserClick(displayedList[activeIndex]);
    }
  };

  const showResultsBox =
    inline ||
    loading ||
    users.length > 0 ||
    (query.trim().length > 0 && query.trim().length < 2) ||
    (query.trim().length >= 2 && users.length === 0);

  const renderUserRow = (user: User, index: number, isRecent = false) => {
    const selected = !showDirectChatOption && isUserSelected(user.id);
    const isHighlighted = index === activeIndex;
    const displayName = user.fullName || user.username;
    const matchQuery = isRecent ? "" : query.trim();

    return (
      <button
        key={user.id}
        type="button"
        onClick={() => handleUserClick(user)}
        onMouseEnter={() => setActiveIndex(index)}
        disabled={!!creatingChatFor}
        className={`w-full flex items-center justify-between gap-3 p-2.5 rounded-xl text-left transition-colors cursor-pointer group ${
          isHighlighted ? "bg-muted" : "hover:bg-muted/70"
        }`}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="relative shrink-0">
            <Avatar className="w-10 h-10 border border-border/50">
              <AvatarImage src={user.avatarUrl || undefined} alt={displayName} />
              <AvatarFallback className="text-sm font-medium bg-primary/10 text-primary">
                {displayName[0]?.toUpperCase()}
              </AvatarFallback>
            </Avatar>
            {user.isOnline && (
              <span
                title="Online"
                className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 border-2 border-background rounded-full"
              />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className="font-semibold text-sm truncate">
                {highlightMatch(displayName, matchQuery)}
              </p>
              {user.isOnline && (
                <span className="text-[10px] font-medium text-green-600 dark:text-green-400 shrink-0">
                  • Online
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground truncate">
              @{highlightMatch(user.username, matchQuery)}
              {user.email && (
                <span className="opacity-70"> · {highlightMatch(user.email, matchQuery)}</span>
              )}
            </p>
          </div>
        </div>

        <div className="shrink-0 flex items-center">
          {creatingChatFor === user.id ? (
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
          ) : showDirectChatOption ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-primary opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity bg-primary/10 px-2.5 py-1 rounded-full">
              <MessageSquarePlus className="h-3.5 w-3.5" />
              Chat
            </span>
          ) : selected ? (
            <Badge variant="secondary" className="rounded-full text-xs gap-1 bg-primary/15 text-primary border-0">
              <Check className="h-3 w-3" />
              Added
            </Badge>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity">
              <UserPlus className="h-3.5 w-3.5" />
              Add
            </span>
          )}
        </div>
      </button>
    );
  };

  return (
    <div className="relative flex flex-col gap-3">
      {/* Search Input */}
      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
        <Input
          ref={inputRef}
          placeholder={placeholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          className="pl-10 pr-9 rounded-full bg-muted/40 border-border/60 focus-visible:ring-1"
        />
        {query && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => {
              setQuery("");
              setUsers([]);
              setActiveIndex(-1);
              inputRef.current?.focus();
            }}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 h-7 w-7 rounded-full text-muted-foreground hover:text-foreground cursor-pointer"
            title="Clear search"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>

      {/* Results Container */}
      {showResultsBox && (
        <div
          className={
            inline
              ? "rounded-xl border bg-muted/20 max-h-72 overflow-y-auto p-1.5 no-scrollbar"
              : "absolute top-full left-0 right-0 mt-1.5 bg-popover border rounded-2xl shadow-lg z-50 max-h-64 overflow-y-auto p-1.5 no-scrollbar"
          }
        >
          {loading ? (
            <div className="space-y-1 p-1">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div key={idx} className="flex items-center gap-3 p-2.5">
                  <Skeleton className="h-10 w-10 rounded-full shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-1/3" />
                    <Skeleton className="h-3 w-2/3" />
                  </div>
                </div>
              ))}
            </div>
          ) : query.trim().length > 0 && query.trim().length < 2 ? (
            <div className="py-6 px-4 text-center text-muted-foreground">
              <Search className="h-6 w-6 mx-auto mb-2 opacity-40" />
              <p className="text-xs font-medium">Keep typing to search</p>
              <p className="text-[11px] opacity-70 mt-0.5">
                Enter at least 2 characters
              </p>
            </div>
          ) : query.trim().length >= 2 && users.length === 0 ? (
            <div className="py-8 px-4 text-center text-muted-foreground">
              <div className="w-11 h-11 rounded-full bg-muted flex items-center justify-center mx-auto mb-2.5">
                <UserX className="h-5 w-5 opacity-60" />
              </div>
              <p className="text-sm font-medium text-foreground">No users found</p>
              <p className="text-xs opacity-75 mt-1">
                No matches for &ldquo;{query.trim()}&rdquo;. Try a name, username, or email.
              </p>
            </div>
          ) : query.trim().length >= 2 ? (
            <div className="space-y-0.5">
              <div className="px-2.5 py-1 flex items-center justify-between text-[11px] text-muted-foreground">
                <span>
                  {users.length} {users.length === 1 ? "result" : "results"}
                </span>
                <span className="hidden sm:inline opacity-70">↑↓ navigate · ↵ select</span>
              </div>
              {users.map((user, index) => renderUserRow(user, index, false))}
            </div>
          ) : inline && showDirectChatOption ? (
            recentUsers.length > 0 ? (
              <div className="space-y-0.5">
                <div className="px-2.5 py-1 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1 font-medium">
                    <Clock className="h-3 w-3" />
                    Recent
                  </span>
                  <button
                    type="button"
                    onClick={clearRecentUsers}
                    className="hover:text-foreground transition-colors cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
                {recentUsers.map((user, index) => renderUserRow(user, index, true))}
              </div>
            ) : (
              <div className="py-8 px-4 text-center text-muted-foreground">
                <div className="w-11 h-11 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto mb-2.5">
                  <Sparkles className="h-5 w-5" />
                </div>
                <p className="text-sm font-medium text-foreground">Start a new conversation</p>
                <p className="text-xs opacity-75 mt-1">
                  Search by display name, @username, or email address
                </p>
              </div>
            )
          ) : null}
        </div>
      )}
    </div>
  );
}
