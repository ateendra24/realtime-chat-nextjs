/* eslint-disable @next/next/no-img-element */
"use client";

import React, { useEffect, useRef, useState } from 'react';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from "@/components/ui/sheet";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
    Calendar,
    AtSign,
    Mail,
    Ban,
    CheckCircle,
    Image as ImageIcon,
    Link2,
    Users,
    ExternalLink,
    Download,
    ChevronRight,
} from "lucide-react";
import type { Chat } from '@/types/global';
import moment from 'moment';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
    DialogClose,
} from "@/components/ui/dialog";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

interface SharedMediaItem {
    id: string;
    fileName: string;
    fileSize: number;
    mimeType: string;
    width?: number | null;
    height?: number | null;
    content?: string | null;
    createdAt: string;
}

interface SharedLinkItem {
    id: string;
    url: string;
    domain: string;
    createdAt: string;
}

interface MutualGroupItem {
    id: string;
    name: string | null;
    description: string | null;
    avatarUrl: string | null;
    createdAt: string;
    updatedAt: string;
    role: 'member' | 'admin' | 'owner';
    memberCount: number;
}

interface DirectChatDetails {
    chatCreatedAt?: string;
    sharedMedia: SharedMediaItem[];
    sharedLinks: SharedLinkItem[];
    mutualGroups: MutualGroupItem[];
}

type InfoTab = 'media' | 'links' | 'groups';

interface DirectChatInfoSheetProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    selectedChat: Chat | null;
    isBlocked: boolean;
    onToggleBlock: () => void;
    onSelectChat?: (chat: Chat) => void;
}

const CACHE_TTL_MS = 30_000;

export function DirectChatInfoSheet({
    isOpen,
    onOpenChange,
    selectedChat,
    isBlocked,
    onToggleBlock,
    onSelectChat,
}: DirectChatInfoSheetProps) {
    const [activeTab, setActiveTab] = useState<InfoTab>('media');
    const [details, setDetails] = useState<DirectChatDetails | null>(null);
    const [loading, setLoading] = useState(false);
    const [previewMedia, setPreviewMedia] = useState<SharedMediaItem | null>(null);
    const cacheRef = useRef<Map<string, { data: DirectChatDetails; fetchedAt: number }>>(new Map());

    const chatId = selectedChat?.id;
    const isDirectChat = selectedChat?.type === 'direct';

    // Reset tab when switching chats
    useEffect(() => {
        setActiveTab('media');
        setPreviewMedia(null);
    }, [chatId]);

    // Lazy-fetch details only when the sheet opens, with in-memory caching
    useEffect(() => {
        if (!isOpen || !chatId || !isDirectChat) return;

        const cached = cacheRef.current.get(chatId);
        if (cached) {
            setDetails(cached.data);
            if (Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
                return;
            }
        } else {
            setDetails(null);
            setLoading(true);
        }

        const controller = new AbortController();

        fetch(`/api/chats/${chatId}/info`, { signal: controller.signal })
            .then((res) => (res.ok ? res.json() : null))
            .then((data: DirectChatDetails | null) => {
                if (!data) return;
                cacheRef.current.set(chatId, { data, fetchedAt: Date.now() });
                setDetails(data);
            })
            .catch((err) => {
                if (err?.name !== 'AbortError') {
                    console.error('Failed to load direct chat info:', err);
                }
            })
            .finally(() => {
                setLoading(false);
            });

        return () => controller.abort();
    }, [isOpen, chatId, isDirectChat]);

    // Only show for direct chats
    if (!selectedChat || !isDirectChat) {
        return null;
    }

    const handleDownloadMedia = async (item: SharedMediaItem) => {
        try {
            const response = await fetch(`/api/images/${item.id}`);
            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);

            const link = document.createElement('a');
            link.href = url;
            link.download = item.fileName || 'image';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);

            window.URL.revokeObjectURL(url);
        } catch (error) {
            console.error('Download failed:', error);
        }
    };

    const handleMutualGroupClick = (group: MutualGroupItem) => {
        if (!onSelectChat) return;
        const groupChat: Chat = {
            id: group.id,
            name: group.name || 'Group Chat',
            displayName: group.name || 'Group Chat',
            description: group.description || undefined,
            type: 'group',
            avatarUrl: group.avatarUrl || undefined,
            createdAt: group.createdAt,
            updatedAt: group.updatedAt,
            role: group.role,
            isAdmin: group.role === 'admin' || group.role === 'owner',
            isOwner: group.role === 'owner',
            memberCount: group.memberCount,
        };
        onOpenChange(false);
        onSelectChat(groupChat);
    };

    const mediaList = details?.sharedMedia ?? [];
    const linksList = details?.sharedLinks ?? [];
    const groupsList = details?.mutualGroups ?? [];
    const chattingSince = details?.chatCreatedAt || selectedChat.createdAt;

    return (
        <>
            <Sheet open={isOpen} onOpenChange={onOpenChange}>
                <SheetContent className="flex flex-col overflow-hidden">
                    <SheetHeader>
                        <SheetTitle>Contact Info</SheetTitle>
                        <SheetDescription>
                            User details, shared media, and mutual groups
                        </SheetDescription>
                    </SheetHeader>

                    <div className="px-4 flex flex-col gap-4 pb-4 overflow-y-auto flex-1 no-scrollbar">
                        {/* Avatar and Basic Info */}
                        <div className="flex flex-col items-center space-y-3">
                            <div className="relative">
                                <Avatar className="w-20 h-20">
                                    <AvatarImage
                                        src={selectedChat.avatarUrl || undefined}
                                        alt={selectedChat.displayName || "User"}
                                    />
                                    <AvatarFallback className="text-2xl">
                                        {(selectedChat.displayName || selectedChat.name || 'U')[0]?.toUpperCase()}
                                    </AvatarFallback>
                                </Avatar>
                                {selectedChat.isOnline && (
                                    <span className="absolute bottom-1 right-1 w-4 h-4 bg-green-500 border-3 border-background rounded-full" />
                                )}
                            </div>

                            <div className="text-center">
                                <h3 className="text-lg font-semibold leading-tight">
                                    {selectedChat.displayName || selectedChat.name || 'Unknown User'}
                                </h3>
                                {selectedChat.username && (
                                    <p className="text-xs text-muted-foreground mt-0.5 flex items-center justify-center gap-1">
                                        <AtSign className="h-3 w-3" />
                                        {selectedChat.username}
                                    </p>
                                )}
                            </div>
                        </div>

                        {/* Metadata rows */}
                        <div className="rounded-xl border bg-muted/20 p-3 space-y-2.5 text-sm">
                            {selectedChat.email && (
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs text-muted-foreground flex items-center gap-1.5 shrink-0">
                                        <Mail className="h-3.5 w-3.5" />
                                        Email
                                    </span>
                                    <span className="text-xs font-medium truncate">{selectedChat.email}</span>
                                </div>
                            )}
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs text-muted-foreground flex items-center gap-1.5 shrink-0">
                                    <Calendar className="h-3.5 w-3.5" />
                                    Chatting since
                                </span>
                                <span className="text-xs font-medium">
                                    {chattingSince
                                        ? moment(chattingSince).format('MMM D, YYYY')
                                        : loading
                                            ? 'Loading...'
                                            : '—'}
                                </span>
                            </div>
                        </div>

                        {/* Segmented Tabs: Media | Links | Groups */}
                        <div className="flex flex-col gap-3 flex-1 min-h-0">
                            <div className="grid grid-cols-3 gap-1 p-1 bg-muted/60 rounded-lg">
                                <button
                                    type="button"
                                    onClick={() => setActiveTab('media')}
                                    className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${activeTab === 'media'
                                            ? 'bg-background text-foreground shadow-xs'
                                            : 'text-muted-foreground hover:text-foreground'
                                        }`}
                                >
                                    <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                                    <span>Media</span>
                                    {details && mediaList.length > 0 && (
                                        <span className="text-[10px] opacity-70">({mediaList.length})</span>
                                    )}
                                </button>

                                <button
                                    type="button"
                                    onClick={() => setActiveTab('links')}
                                    className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${activeTab === 'links'
                                            ? 'bg-background text-foreground shadow-xs'
                                            : 'text-muted-foreground hover:text-foreground'
                                        }`}
                                >
                                    <Link2 className="h-3.5 w-3.5 shrink-0" />
                                    <span>Links</span>
                                    {details && linksList.length > 0 && (
                                        <span className="text-[10px] opacity-70">({linksList.length})</span>
                                    )}
                                </button>

                                <button
                                    type="button"
                                    onClick={() => setActiveTab('groups')}
                                    className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${activeTab === 'groups'
                                            ? 'bg-background text-foreground shadow-xs'
                                            : 'text-muted-foreground hover:text-foreground'
                                        }`}
                                >
                                    <Users className="h-3.5 w-3.5 shrink-0" />
                                    <span>Groups</span>
                                    {details && groupsList.length > 0 && (
                                        <span className="text-[10px] opacity-70">({groupsList.length})</span>
                                    )}
                                </button>
                            </div>

                            {/* Tab Content */}
                            {loading && !details ? (
                                <div className="grid grid-cols-3 gap-1.5">
                                    {Array.from({ length: 6 }).map((_, i) => (
                                        <Skeleton key={i} className="aspect-square rounded-md" />
                                    ))}
                                </div>
                            ) : activeTab === 'media' ? (
                                mediaList.length > 0 ? (
                                    <div className="grid grid-cols-3 gap-1.5">
                                        {mediaList.map((item) => (
                                            <button
                                                key={item.id}
                                                type="button"
                                                onClick={() => setPreviewMedia(item)}
                                                className="group relative aspect-square rounded-md overflow-hidden bg-muted cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary"
                                                title={item.fileName}
                                            >
                                                <img
                                                    src={`/api/images/${item.id}`}
                                                    alt={item.fileName}
                                                    loading="lazy"
                                                    className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                                                />
                                            </button>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="flex flex-col items-center justify-center py-8 text-center text-muted-foreground">
                                        <ImageIcon className="h-8 w-8 mb-2 opacity-40" />
                                        <p className="text-xs font-medium">No shared media yet</p>
                                        <p className="text-[11px] opacity-70 mt-0.5">
                                            Photos shared in this chat will appear here
                                        </p>
                                    </div>
                                )
                            ) : activeTab === 'links' ? (
                                linksList.length > 0 ? (
                                    <div className="flex flex-col gap-2">
                                        {linksList.map((link) => (
                                            <a
                                                key={link.id}
                                                href={link.url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="flex items-start justify-between gap-2.5 p-2.5 rounded-lg border bg-muted/20 hover:bg-muted/50 transition-colors group"
                                            >
                                                <div className="flex items-start gap-2.5 min-w-0">
                                                    <div className="w-8 h-8 rounded-md bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                                                        <Link2 className="h-4 w-4" />
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="text-xs font-semibold truncate">
                                                            {link.domain}
                                                        </p>
                                                        <p className="text-[11px] text-muted-foreground truncate">
                                                            {link.url}
                                                        </p>
                                                        <p className="text-[10px] text-muted-foreground/70 mt-0.5">
                                                            {moment(link.createdAt).format('MMM D, YYYY')}
                                                        </p>
                                                    </div>
                                                </div>
                                                <ExternalLink className="h-3.5 w-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0 mt-1" />
                                            </a>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="flex flex-col items-center justify-center py-8 text-center text-muted-foreground">
                                        <Link2 className="h-8 w-8 mb-2 opacity-40" />
                                        <p className="text-xs font-medium">No shared links yet</p>
                                        <p className="text-[11px] opacity-70 mt-0.5">
                                            URLs shared in this chat will appear here
                                        </p>
                                    </div>
                                )
                            ) : groupsList.length > 0 ? (
                                <div className="flex flex-col gap-2">
                                    {groupsList.map((group) => (
                                        <button
                                            key={group.id}
                                            type="button"
                                            onClick={() => handleMutualGroupClick(group)}
                                            className="flex items-center justify-between gap-2.5 p-2 rounded-lg border bg-muted/20 hover:bg-muted/50 transition-colors text-left cursor-pointer group"
                                        >
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                <Avatar className="w-9 h-9 shrink-0">
                                                    <AvatarImage
                                                        src={group.avatarUrl || undefined}
                                                        alt={group.name || "Group"}
                                                    />
                                                    <AvatarFallback className="text-xs">
                                                        {(group.name || 'G')[0]?.toUpperCase()}
                                                    </AvatarFallback>
                                                </Avatar>
                                                <div className="min-w-0">
                                                    <p className="text-xs font-semibold truncate">
                                                        {group.name || 'Unnamed Group'}
                                                    </p>
                                                    <p className="text-[11px] text-muted-foreground">
                                                        {group.memberCount} {group.memberCount === 1 ? 'member' : 'members'}
                                                    </p>
                                                </div>
                                            </div>
                                            <ChevronRight className="h-4 w-4 text-muted-foreground opacity-60 group-hover:opacity-100 transition-opacity shrink-0" />
                                        </button>
                                    ))}
                                </div>
                            ) : (
                                <div className="flex flex-col items-center justify-center py-8 text-center text-muted-foreground">
                                    <Users className="h-8 w-8 mb-2 opacity-40" />
                                    <p className="text-xs font-medium">No mutual groups</p>
                                    <p className="text-[11px] opacity-70 mt-0.5">
                                        Groups you both belong to will appear here
                                    </p>
                                </div>
                            )}
                        </div>

                        {/* Block / Unblock Action */}
                        <div className="pt-4 border-t mt-auto">
                            <Dialog>
                                <DialogTrigger asChild>
                                    <Button
                                        variant={isBlocked ? "outline" : "destructive"}
                                        className="w-full cursor-pointer"
                                    >
                                        {isBlocked ? (
                                            <>
                                                <CheckCircle className="mr-2 h-4 w-4" />
                                                Unblock User
                                            </>
                                        ) : (
                                            <>
                                                <Ban className="mr-2 h-4 w-4" />
                                                Block User
                                            </>
                                        )}
                                    </Button>
                                </DialogTrigger>
                                <DialogContent>
                                    <DialogHeader>
                                        <DialogTitle>
                                            {isBlocked ? "Unblock User" : "Block User"}
                                        </DialogTitle>
                                        <DialogDescription>
                                            {isBlocked
                                                ? "Are you sure you want to unblock this user? They will be able to send you messages again."
                                                : "Are you sure you want to block this user? They will not be able to send you messages."
                                            }
                                        </DialogDescription>
                                    </DialogHeader>
                                    <DialogFooter>
                                        <DialogClose asChild>
                                            <Button variant="outline" className='cursor-pointer'>Cancel</Button>
                                        </DialogClose>
                                        <DialogClose asChild>
                                            <Button
                                                onClick={onToggleBlock}
                                                variant={isBlocked ? "default" : "destructive"}
                                                className='cursor-pointer'
                                            >
                                                {isBlocked ? "Unblock" : "Block"}
                                            </Button>
                                        </DialogClose>
                                    </DialogFooter>
                                </DialogContent>
                            </Dialog>
                        </div>
                    </div>
                </SheetContent>
            </Sheet>

            {/* Full-screen Lightbox for Shared Media */}
            <Dialog open={!!previewMedia} onOpenChange={(open) => !open && setPreviewMedia(null)}>
                <DialogContent className="max-w-4xl max-h-[90vh] p-0 overflow-hidden">
                    <VisuallyHidden>
                        <DialogTitle>Image Viewer - {previewMedia?.fileName}</DialogTitle>
                    </VisuallyHidden>
                    {previewMedia && (
                        <>
                            <div className="relative bg-black/90 flex items-center justify-center">
                                <img
                                    src={`/api/images/${previewMedia.id}`}
                                    alt={previewMedia.fileName}
                                    className="w-full h-auto max-h-[80vh] object-contain"
                                />
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    className="absolute bottom-4 right-4 bg-black/60 text-white hover:bg-black/80 cursor-pointer"
                                    onClick={() => handleDownloadMedia(previewMedia)}
                                >
                                    <Download className="h-4 w-4 mr-1" />
                                    Download
                                </Button>
                            </div>
                            {previewMedia.content && (
                                <div className="p-4 border-t">
                                    <p className="text-sm">{previewMedia.content}</p>
                                </div>
                            )}
                        </>
                    )}
                </DialogContent>
            </Dialog>
        </>
    );
}
