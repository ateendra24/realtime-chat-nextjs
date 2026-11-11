"use client";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MessageSquare, Users, Search, X, UserPlus, Sun, Moon, Plus, Ban, ShieldCheck, ChevronDown, Pin, PinOff, Star } from "lucide-react";
import { useRealtime } from "@/hooks/useRealtime";
import { Input } from "./ui/input";
import { Skeleton } from "./ui/skeleton";
import moment from 'moment';
import { useTheme } from "next-themes";
import { AnimatedListItem } from "./magicui/animated-list";
import type { Chat, ChatListProps, Message, TypingEvent } from '@/types/global';
import { useUser } from "@clerk/nextjs";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "./ui/dropdown-menu";
import { ScrollArea } from "./ui/scroll-area";
import { useIsMobile } from "@/hooks/use-mobile";
import { useSidebar } from "./ui/sidebar";
import { siteConfig } from "@/config/siteConfig";
import NumberFlow from "@number-flow/react";

export function ChatList({ onChatSelect, onCreateGroup, onSearchUsers, selectedChatId, refreshTrigger, onTotalUnreadChange, blockedUsers, onBlockUser, onUnblockUser, onCloseChat }: ChatListProps & { onTotalUnreadChange?: (count: number) => void }) {
  const [chats, setChats] = useState<Chat[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'direct' | 'group' | 'unread' | 'favourite'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const { client: realtimeClient } = useRealtime();
  const { setTheme, theme } = useTheme();
  const isMobile = useIsMobile();
  const { toggleSidebar } = useSidebar();
  const { user } = useUser();

  // ----- Typing indicator state per chat: chatId -> Map<userId, userName> -----
  const [chatTypingUsers, setChatTypingUsers] = useState<Record<string, Map<string, string>>>({});
  const typingTimeoutsRef = useRef<Map<string, NodeJS.Timeout>>(new Map());

  // ----- Pinned chats (local, max 2) -----
  const PIN_STORAGE_KEY = 'chatflow_pinned_chats';
  const [pinnedChatIds, setPinnedChatIds] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem(PIN_STORAGE_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  const togglePin = useCallback((chatId: string) => {
    setPinnedChatIds(prev => {
      let next: string[];
      if (prev.includes(chatId)) {
        next = prev.filter(id => id !== chatId);
      } else {
        if (prev.length >= 2) return prev; // max 2 pins
        next = [...prev, chatId];
      }
      try { localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(next)); } catch { /* noop */ }
      return next;
    });
  }, []);

  // ----- Favourite chats (local) -----
  const FAV_STORAGE_KEY = 'chatflow_favourite_chats';
  const [favouriteChatIds, setFavouriteChatIds] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem(FAV_STORAGE_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  const toggleFavourite = useCallback((chatId: string) => {
    setFavouriteChatIds(prev => {
      const next = prev.includes(chatId)
        ? prev.filter(id => id !== chatId)
        : [...prev, chatId];
      try { localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify(next)); } catch { /* noop */ }
      return next;
    });
  }, []);

  // Debounce search query to reduce filtering operations
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    fetchChats();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Refresh when refreshTrigger changes
  useEffect(() => {
    if (refreshTrigger && refreshTrigger > 0) {
      fetchChats(false); // Don't show loading when refreshing
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshTrigger]);

  // Throttle real-time updates to prevent excessive API calls
  const lastFetchRef = useRef<number>(0);
  const pendingRefreshRef = useRef<boolean>(false);

  const throttledRefresh = useCallback(() => {
    const now = Date.now();
    const timeSinceLastFetch = now - lastFetchRef.current;

    if (timeSinceLastFetch >= 2000) { // Minimum 2 seconds between fetches
      lastFetchRef.current = now;
      pendingRefreshRef.current = false;
      fetchChats(false);
    } else if (!pendingRefreshRef.current) {
      pendingRefreshRef.current = true;
      setTimeout(() => {
        if (pendingRefreshRef.current) {
          lastFetchRef.current = Date.now();
          pendingRefreshRef.current = false;
          fetchChats(false);
        }
      }, 2000 - timeSinceLastFetch);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Listen for real-time updates using Ably
  useEffect(() => {
    if (!realtimeClient) return;

    const handleNewMessage = (message: Message) => {
      // Optimistically update the chat list for immediate feedback
      setChats(prevChats => {
        const chatId = message.chatId;
        if (!chatId) return prevChats;

        const chatIndex = prevChats.findIndex(c => c.id === chatId);

        if (chatIndex === -1) {
          // New chat - trigger full refresh
          throttledRefresh();
          return prevChats;
        }

        // Update existing chat
        const updatedChats = [...prevChats];
        const chat = { ...updatedChats[chatIndex] };

        // Update last message - convert string to Date if needed
        const createdAt = typeof message.createdAt === 'string'
          ? new Date(message.createdAt)
          : message.createdAt;

        chat.lastMessage = {
          content: message.content,
          createdAt: createdAt,
          userName: message.user,
          userId: message.userId,
        };

        // Increment unread count only if this chat is not currently selected
        if (selectedChatId !== chatId) {
          chat.unreadCount = (chat.unreadCount || 0) + 1;
        }

        // Move to top
        updatedChats.splice(chatIndex, 1);
        updatedChats.unshift(chat);

        return updatedChats;
      });

      // Still trigger throttled refresh for full sync
      throttledRefresh();
    };

    const handleChatListUpdate = (data: { chatId?: string }) => {
      // Immediate update for chat list changes
      const chatId = data?.chatId;

      if (chatId) {
        setChats(prevChats => {
          const chatIndex = prevChats.findIndex(c => c.id === chatId);
          if (chatIndex !== -1) {
            // Move this chat to top if it exists
            const updatedChats = [...prevChats];
            const chat = updatedChats.splice(chatIndex, 1)[0];
            updatedChats.unshift(chat);
            return updatedChats;
          }
          return prevChats;
        });
      }

      throttledRefresh();
    };

    const handleGlobalChatListUpdate = () => {
      // For global updates, just trigger refresh
      throttledRefresh();
    };

    const handleTyping = (data: TypingEvent) => {
      if (!data?.chatId || (user && data.userId === user.id)) return;

      setChatTypingUsers(prev => {
        const currentMap = new Map(prev[data.chatId] || []);
        const key = `${data.chatId}-${data.userId}`;

        if (data.isTyping) {
          const userName = data.userName || 'Someone';
          currentMap.set(data.userId, userName);

          // Clear previous timeout
          if (typingTimeoutsRef.current.has(key)) {
            clearTimeout(typingTimeoutsRef.current.get(key)!);
          }

          // Auto-clear typing after 3 seconds
          const timeout = setTimeout(() => {
            setChatTypingUsers(curr => {
              const updatedMap = new Map(curr[data.chatId] || []);
              updatedMap.delete(data.userId);
              if (updatedMap.size === 0) {
                const next = { ...curr };
                delete next[data.chatId];
                return next;
              }
              return { ...curr, [data.chatId]: updatedMap };
            });
            typingTimeoutsRef.current.delete(key);
          }, 3000);

          typingTimeoutsRef.current.set(key, timeout);
        } else {
          currentMap.delete(data.userId);
          if (typingTimeoutsRef.current.has(key)) {
            clearTimeout(typingTimeoutsRef.current.get(key)!);
            typingTimeoutsRef.current.delete(key);
          }
        }

        if (currentMap.size === 0) {
          const next = { ...prev };
          delete next[data.chatId];
          return next;
        }

        return { ...prev, [data.chatId]: currentMap };
      });
    };

    const unsubMessage = realtimeClient.onMessage(handleNewMessage);
    const unsubChatList = realtimeClient.onChatListUpdate(handleChatListUpdate);
    const unsubGlobal = realtimeClient.onGlobalChatListUpdate(handleGlobalChatListUpdate);
    const unsubTyping = realtimeClient.onTyping(handleTyping);

    return () => {
      unsubMessage?.();
      unsubChatList?.();
      unsubGlobal?.();
      unsubTyping?.();
      typingTimeoutsRef.current.forEach(timeout => clearTimeout(timeout));
      typingTimeoutsRef.current.clear();
    };
  }, [realtimeClient, throttledRefresh, selectedChatId, user]);

  // Ensure all chats are joined in real-time client to receive typing & message events
  useEffect(() => {
    if (realtimeClient && chats.length > 0) {
      chats.forEach(c => realtimeClient.joinChat(c.id));
    }
  }, [realtimeClient, chats]);

  const fetchChats = useCallback(async (showLoadingState = true) => {
    try {
      if (showLoadingState) {
        setLoading(true);
      }

      // Use cache-control headers to reduce server load
      const response = await fetch("/api/chats", {
        headers: {
          'Cache-Control': 'max-age=30', // Cache for 30 seconds
        }
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();

      // Update total unread count if callback provided
      if (onTotalUnreadChange && typeof data.totalUnreadCount === 'number') {
        onTotalUnreadChange(data.totalUnreadCount);
      }

      // Only update state if data has actually changed
      setChats(prevChats => {
        const newChats = data.chats || [];
        if (JSON.stringify(prevChats) !== JSON.stringify(newChats)) {
          return newChats;
        }
        return prevChats;
      });

      // Join chat channels for real-time events
      if (realtimeClient && data.chats) {
        data.chats.forEach((c: Chat) => realtimeClient.joinChat(c.id));
      }
    } catch (error) {
      console.error("Error fetching chats:", error);
    } finally {
      if (showLoadingState) {
        setLoading(false);
      }
    }
  }, [onTotalUnreadChange]);

  const getChatDisplayName = useCallback((chat: Chat) => {
    if (chat.type === 'direct') {
      // For direct chats, prioritize username, then displayName
      return chat.username || chat.displayName || 'Unknown User';
    }

    if (chat.type === 'group') {
      return chat.name || 'Unnamed Group';
    }

    // Fallback
    return chat.displayName || chat.name || 'Direct Chat';
  }, []);

  const getChatAvatar = useCallback((chat: Chat) => {
    // For both direct and group chats, use the avatarUrl if available
    return chat.avatarUrl || undefined;
  }, []);

  const getLastMessagePreview = useCallback((chat: Chat) => {
    if (chat.lastMessage) {
      return `${chat.lastMessage.userName.split(' ')[0]}: ${chat.lastMessage.content}`;
    }
    return chat.description || (chat.type === 'group' ? 'Group chat' : 'No messages yet');
  }, []);

  const getChatIcon = useCallback((chat: Chat) => {
    if (chat.type === 'group') {
      return <Users className="h-4 w-4" />;
    }
    return <MessageSquare className="h-4 w-4" />;
  }, []);

  const highlightText = useCallback((text: string, query: string) => {
    if (!query.trim()) return text;

    const regex = new RegExp(`(${query})`, 'gi');
    const parts = text.split(regex);

    return parts.map((part, index) =>
      regex.test(part) ? (
        <span key={index} className="bg-yellow-200 dark:bg-yellow-800 rounded px-0.5">
          {part}
        </span>
      ) : part
    );
  }, []);

  // Memoize filtered and sorted chats to prevent unnecessary recalculations
  const filteredAndSortedChats = useMemo(() => {
    const filtered = chats.filter(chat => {
      // First filter by type/category
      if (filter === 'unread' && (chat.unreadCount || 0) === 0) {
        return false;
      }
      if (filter === 'favourite' && !favouriteChatIds.includes(chat.id)) {
        return false;
      }
      if (filter !== 'all' && filter !== 'unread' && filter !== 'favourite' && chat.type !== filter) {
        return false;
      }

      // Then filter by search query (use debounced query)
      if (debouncedSearchQuery.trim()) {
        const query = debouncedSearchQuery.toLowerCase();
        const displayName = getChatDisplayName(chat).toLowerCase();
        const lastMessageContent = chat.lastMessage?.content?.toLowerCase() || '';
        const lastMessageUser = chat.lastMessage?.userName?.toLowerCase() || '';

        return displayName.includes(query) ||
          lastMessageContent.includes(query) ||
          lastMessageUser.includes(query);
      }

      return true;
    });

    // Sort: pinned first (preserve pin order), then by last message time
    return filtered.sort((a, b) => {
      const aPinIdx = pinnedChatIds.indexOf(a.id);
      const bPinIdx = pinnedChatIds.indexOf(b.id);
      const aPinned = aPinIdx !== -1;
      const bPinned = bPinIdx !== -1;

      if (aPinned && bPinned) return aPinIdx - bPinIdx; // preserve pin order
      if (aPinned) return -1;
      if (bPinned) return 1;

      const aTime = a.lastMessage?.createdAt ? new Date(a.lastMessage.createdAt).getTime() : 0;
      const bTime = b.lastMessage?.createdAt ? new Date(b.lastMessage.createdAt).getTime() : 0;
      return bTime - aTime;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chats, filter, debouncedSearchQuery, pinnedChatIds, favouriteChatIds]);

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-4 py-2">
        <div className="flex items-end justify-between">
          <h2 className="text-lg font-semibold">{siteConfig.name}</h2>
          <div className="flex space-x-2">
            {theme === "light" ? (
              <Button size="icon" onClick={() => setTheme("dark")} className='cursor-pointer rounded-full'>
                <Sun className="h-4 w-4" strokeWidth={1.5} />
              </Button>
            ) : (
              <Button size="icon" onClick={() => setTheme("light")} className='cursor-pointer rounded-full'>
                <Moon className="h-4 w-4" strokeWidth={1.5} />
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="icon"
                  variant="secondary"
                  className="h-9 w-9 p-0 rounded-full hover:bg-accent cursor-pointer data-[state=open]:bg-accent"
                >
                  <Plus className="h-4 w-4 rotate-90" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="center" className="w-48 rounded-xl">
                <DropdownMenuItem onClick={onSearchUsers} className="cursor-pointer rounded-lg">
                  <UserPlus className="h-4 w-4 mr-2" />
                  <span>Search Users</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onCreateGroup} className="cursor-pointer rounded-lg">
                  <Users className="h-4 w-4 mr-2" />
                  <span>New Group</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      {/* Search Input */}
      <div className="relative px-4 py-2">
        <Search className="absolute w-4 h-4 left-7 top-4.5 text-muted-foreground pointer-events-none" />
        <Input
          className="pl-9 pr-9 rounded-full"
          placeholder="Search chats..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        {searchQuery && (
          <Button
            variant="ghost"
            size="sm"
            className="absolute right-6 top-3.5 h-6 w-6 p-0"
            onClick={() => setSearchQuery('')}
          >
            <X className="h-3 w-3" />
          </Button>
        )}
      </div>

      {/* {filter} */}
      <div className="flex space-x-2 rounded-full mx-4 p-1 overflow-x-auto no-scrollbar">
        <Button
          variant={filter === 'all' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setFilter('all')}
          className="rounded-full text-[12px] px-4! h-7! cursor-pointer shrink-0"
        >
          All
        </Button>
        <Button
          variant={filter === 'unread' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setFilter('unread')}
          className="rounded-full text-[12px] px-4! h-7! cursor-pointer shrink-0"
        >
          Unread
        </Button>
        <Button
          variant={filter === 'favourite' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setFilter('favourite')}
          className="rounded-full text-[12px] px-4! h-7! cursor-pointer shrink-0"
        >
          Favourites
        </Button>
        <Button
          variant={filter === 'direct' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setFilter('direct')}
          className="rounded-full text-[12px] px-4! h-7! cursor-pointer shrink-0"
        >
          {/* <MessageSquare className="h-3 w-3 mr-1" /> */}
          Direct
        </Button>
        <Button
          variant={filter === 'group' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setFilter('group')}
          className="rounded-full text-[12px] px-4! h-7! cursor-pointer shrink-0"
        >
          {/* <Users className="h-3 w-3 mr-1" /> */}
          Groups
        </Button>
      </div>

      {loading ? (
        <div className="p-4 text-center text-muted-foreground space-y-6">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="flex items-center space-x-4 animate-pulse">
              <Skeleton className="h-10 w-10 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-2/5" />
                <Skeleton className="h-3 w-3/5" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex-1">
          {filteredAndSortedChats.length === 0 ? (
            <div className="p-4 text-center text-muted-foreground ">
              <div className="mb-2">
                {debouncedSearchQuery.trim() ? (
                  <Search className="h-8 w-8 mx-auto mb-2" />
                ) : filter === 'group' ? (
                  <Users className="h-8 w-8 mx-auto mb-2" />
                ) : filter === 'favourite' ? (
                  <Star className="h-8 w-8 mx-auto mb-2" />
                ) : (
                  <MessageSquare className="h-8 w-8 mx-auto mb-2" />
                )}
              </div>
              <p>
                {debouncedSearchQuery.trim()
                  ? `No chats found for "${debouncedSearchQuery}"`
                  : filter === 'favourite'
                    ? 'No favourite chats yet'
                    : filter === 'unread'
                      ? 'No unread chats'
                      : `No ${filter === 'all' ? 'chats' : filter === 'group' ? 'groups' : 'direct chats'} yet`
                }
              </p>
              {!debouncedSearchQuery.trim() && filter === 'group' && (
                <Button
                  variant="link"
                  onClick={onCreateGroup}
                  className="mt-2 cursor-pointer"
                >
                  Create your first group
                </Button>
              )}
              {!debouncedSearchQuery.trim() && filter === 'all' && (
                <Button
                  variant="link"
                  onClick={onSearchUsers}
                  className="mt-2 cursor-pointer"
                >
                  Search for users
                </Button>
              )}
            </div>
          ) : (
            <>
              {/* Chat List */}
              <ScrollArea className="p-2 h-[70vh]">
                {filteredAndSortedChats.map((chat) => (
                  <AnimatedListItem key={chat.id}>
                    <div
                      key={chat.id}
                      onClick={() => { if (isMobile) toggleSidebar(); onChatSelect?.(chat); }}
                      className={`group/chat flex items-center mb-1 space-x-3 p-3 border border-transparent rounded-2xl cursor-pointer hover:bg-muted transition-colors ${selectedChatId === chat.id
                        ? '!bg-border'
                        : chat.unreadCount && chat.unreadCount > 0 && selectedChatId !== chat.id
                          ? 'bg-primary/10 border border-primary/30! hover:bg-primary/20'
                          : ''
                        }`}
                    >
                      <Avatar className="w-10 h-10">
                        <AvatarImage src={getChatAvatar(chat)} alt={getChatDisplayName(chat)} />
                        <AvatarFallback>
                          {getChatIcon(chat)}
                        </AvatarFallback>
                      </Avatar>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <p className="font-bold text-sm truncate text-accent-foreground">
                            {debouncedSearchQuery ? highlightText(getChatDisplayName(chat), debouncedSearchQuery) : getChatDisplayName(chat)}
                          </p>
                          <span className="text-xs text-muted-foreground">
                            {chat.lastMessage?.createdAt ?
                              moment(chat.lastMessage?.createdAt).format('l') === moment().format('l') ?
                                (moment(chat?.lastMessage?.createdAt).format('LT')) :
                                moment(chat?.lastMessage?.createdAt).format('ll') : moment(chat?.createdAt).format('l')}
                          </span>
                        </div>

                        <div className="flex items-center justify-between mt-1">
                          {chatTypingUsers[chat.id] && chatTypingUsers[chat.id].size > 0 ? (
                            <div className="flex items-center text-xs text-primary-foreground font-medium flex-1 min-w-0 mr-1 animate-in fade-in duration-200">
                              <span className=" mr-1.5 font-bold min-w-0 line-clamp-1 break-all">
                                {chat.type === 'group' ? (
                                  (() => {
                                    const names = Array.from(chatTypingUsers[chat.id].values());
                                    if (names.length === 1) {
                                      return `${names[0]} is typing`;
                                    } else if (names.length === 2) {
                                      return `${names[0]} and ${names[1]} are typing`;
                                    } else if (names.length > 2) {
                                      return `${names[0]} and ${names.length - 1} others are typing`;
                                    }
                                    return 'typing';
                                  })()
                                ) : 'typing'}
                              </span>
                              <span className="flex items-center gap-0.5 h-3 mt-1 shrink-0">
                                <span className="w-1 h-1 bg-primary-foreground rounded-full animate-bounce [animation-delay:-0.15s]"></span>
                                <span className="w-1 h-1 bg-primary-foreground rounded-full animate-bounce"></span>
                                <span className="w-1 h-1 bg-primary-foreground rounded-full animate-bounce [animation-delay:-0.3s]"></span>
                              </span>
                            </div>
                          ) : (
                            <p className="text-xs text-muted-foreground line-clamp-1 break-all flex-1 min-w-0 mr-0">
                              {debouncedSearchQuery ? highlightText(getLastMessagePreview(chat), debouncedSearchQuery) : getLastMessagePreview(chat)}
                            </p>
                          )}
                          <div className="flex items-center space-x-1">
                            {/* Unread message count - hide for currently selected chat to prevent flicker */}
                            {typeof chat.unreadCount === 'number' &&
                              chat.unreadCount > 0 &&
                              selectedChatId !== chat.id && (
                                <Badge variant="destructive" className="text-xs min-w-[20px] rounded-full px-1.5 py-0">
                                  {chat.unreadCount > 99 ? '99+' : (
                                    <NumberFlow
                                      value={chat.unreadCount}
                                      format={{ notation: 'compact' }}
                                      locales="en-US"
                                    />
                                  )}
                                </Badge>
                              )}
                            {/* Role badge for group chats */}
                            {chat.type === 'group' && (chat.role === 'owner' || chat.isOwner) && (
                              <Badge className="text-xs rounded-full">
                                Owner
                              </Badge>
                            )}
                            {chat.type === 'group' && chat.role === 'admin' && (
                              <Badge className="text-xs rounded-full">
                                Admin
                              </Badge>
                            )}
                            {chat.type === 'group' && chat.isAdmin && !chat.role && (
                              <Badge className="text-xs rounded-full">
                                Admin
                              </Badge>
                            )}
                            {/* Pin badge */}
                            {pinnedChatIds.includes(chat.id) && (
                              <Pin className="h-3 w-3 shrink-0" />
                            )}
                            {/* {getChatIcon(chat)} */}
                            {/* Chat context menu */}
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <div
                                  role="button"
                                  onClick={(e) => e.stopPropagation()}
                                  className="w-0 opacity-0 scale-75 group-hover/chat:w-4 group-hover/chat:opacity-100 group-hover/chat:scale-100 transition-all duration-200 ease-out overflow-hidden flex items-center justify-center cursor-pointer rounded-full hover:bg-accent p-0.5"
                                >
                                  <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                                </div>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent
                                align="end"
                                className="w-full max-w-52 rounded-2xl"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {/* Favourite / Unfavourite */}
                                <DropdownMenuItem
                                  className="cursor-pointer rounded-xl"
                                  onClick={() => toggleFavourite(chat.id)}
                                >
                                  {favouriteChatIds.includes(chat.id) ? (
                                    <>
                                      <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                                      Remove from Favourites
                                    </>
                                  ) : (
                                    <>
                                      <Star className="h-4 w-4" />
                                      Add to Favourites
                                    </>
                                  )}
                                </DropdownMenuItem>
                                {/* Pin / Unpin */}
                                {pinnedChatIds.includes(chat.id) ? (
                                  <DropdownMenuItem
                                    className="cursor-pointer rounded-xl"
                                    onClick={() => togglePin(chat.id)}
                                  >
                                    <PinOff className="h-4 w-4" />
                                    Unpin Chat
                                  </DropdownMenuItem>
                                ) : pinnedChatIds.length < 2 ? (
                                  <DropdownMenuItem
                                    className="cursor-pointer rounded-xl"
                                    onClick={() => togglePin(chat.id)}
                                  >
                                    <Pin className="h-4 w-4" />
                                    Pin Chat
                                  </DropdownMenuItem>
                                ) : null}
                                {selectedChatId === chat.id && (
                                  <DropdownMenuItem
                                    className="cursor-pointer rounded-xl"
                                    onClick={() => onCloseChat?.()}
                                  >
                                    <X className="h-4 w-4" />
                                    Close Chat
                                  </DropdownMenuItem>
                                )}
                                <DropdownMenuSeparator />
                                {chat.type === 'direct' && chat.otherUserId && (
                                  blockedUsers?.has(chat.otherUserId) ? (
                                    <DropdownMenuItem
                                      className="cursor-pointer rounded-xl"
                                      onClick={() => onUnblockUser?.(chat.otherUserId!)}
                                    >
                                      <ShieldCheck className="h-4 w-4 text-green-500" />
                                      Unblock User
                                    </DropdownMenuItem>
                                  ) : (
                                    <DropdownMenuItem
                                      className="cursor-pointer rounded-2xl hover:bg-destructive! hover:text-destructive-foreground!"
                                      onClick={() => onBlockUser?.(chat.otherUserId!)}
                                    >
                                      <Ban className="h-4 w-4" />
                                      Block User
                                    </DropdownMenuItem>
                                  )
                                )}
                                {chat.type === 'group' && (
                                  <DropdownMenuItem disabled className="cursor-default rounded-lg text-muted-foreground text-xs">
                                    More options coming soon
                                  </DropdownMenuItem>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </div>
                      </div>
                    </div>
                  </AnimatedListItem>
                ))}
              </ScrollArea>
            </>
          )}
        </div>
      )}


    </div>
  );
}
