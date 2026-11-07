"use client";
import React, { useEffect } from "react";
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarInset,
    SidebarProvider,
} from "@/components/ui/sidebar";
import { ChatList } from "@/components/ChatList";
import UserFooter from "@/components/UserFooter";
import { LoadingPage } from "@/components/LoadingPage";
import { ChatHeader } from "@/components/ChatHeader";
import { Messages } from "@/components/Messages";
import { MessageInput } from "@/components/MessageInput";
import { ChatDialogs } from "@/components/ChatDialogs";
import { useChatLogic } from "@/hooks/useChatLogic";
import { Toaster } from "@/components/ui/sonner";
import type { Message } from "@/types/global";
import { siteConfig } from "@/config/siteConfig";
import { Image as ImageIcon } from "lucide-react";
import { toast } from "sonner";

export default function ChatPage() {
    const [totalUnreadCount, setTotalUnreadCount] = React.useState(0);
    const [isDraggingOver, setIsDraggingOver] = React.useState(false);
    const [droppedImage, setDroppedImage] = React.useState<File | null>(null);
    const dragCounterRef = React.useRef(0);

    const {
        // State
        messages,
        input,
        setInput,
        selectedChat,
        setSelectedChat,
        showCreateGroup,
        setShowCreateGroup,
        showUserSearch,
        setShowUserSearch,
        chatListRefresh,
        messagesLoading,
        hasMoreMessages,
        loadingMoreMessages,
        scrollAreaRef,
        messagesEndRef,
        user,
        isLoaded,
        typingUsers,

        // Functions
        sendMessage,
        handleKeyPress,
        handleChatSelect,
        loadMoreMessages,
        handleGroupCreated,
        handleDirectChat,
        handleLeaveGroup,
        handleUpdateGroup,
        handleRemoveMember,
        refreshMembers,
        handleReaction,
        handleEditMessage,
        handleDeleteMessage,
        handleReplyMessage,
        cancelReply,
        handleSaveEdit,
        handleCancelEdit,
        addImageMessage,
        handleTyping,
        // Search
        setSearchQuery,
        searchResults,
        currentSearchResultIndex,
        handleNextSearchResult,
        handlePrevSearchResult,
        editingMessage,
        replyingToMessage,
        blockUser,
        unblockUser,
        blockedUsers,
        blockedByUsers,
    } = useChatLogic();

    // Check if current chat is blocked
    const isChatBlocked = React.useMemo(() => {
        if (!selectedChat || selectedChat.type !== 'direct' || !selectedChat.otherUserId) return false;

        // Blocked by me OR Blocked by them
        return blockedUsers?.has(selectedChat.otherUserId) || blockedByUsers?.has(selectedChat.otherUserId);
    }, [selectedChat, blockedUsers, blockedByUsers]);

    const handleImageSent = (imageMessage: Message) => {
        // Add the image message immediately to the sender's view (optimistic update)
        addImageMessage(imageMessage);
    };

    const canDropImage = Boolean(selectedChat && !isChatBlocked && !editingMessage);

    const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
        if (!canDropImage) return;
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        dragCounterRef.current += 1;
        setIsDraggingOver(true);
    };

    const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
        if (!canDropImage) return;
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
    };

    const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
        if (!canDropImage) return;
        e.preventDefault();
        dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
        if (dragCounterRef.current === 0) {
            setIsDraggingOver(false);
        }
    };

    const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
        if (!canDropImage) return;
        e.preventDefault();
        dragCounterRef.current = 0;
        setIsDraggingOver(false);

        const file = e.dataTransfer.files?.[0];
        if (!file) return;

        if (!file.type.startsWith('image/')) {
            toast.error('Please drop an image file');
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            toast.error('Image must be less than 10MB');
            return;
        }

        setDroppedImage(file);
    };

    const handleDroppedImageHandled = React.useCallback(() => {
        setDroppedImage(null);
    }, []);

    // Update document title with unread count
    useEffect(() => {
        if (totalUnreadCount > 0) {
            document.title = `(${totalUnreadCount}) ${siteConfig.name}`;
        } else {
            document.title = siteConfig.name;
        }
    }, [totalUnreadCount]);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                setSelectedChat(null);
            }
        };

        document.addEventListener("keydown", handleKeyDown);

        return () => {
            document.removeEventListener("keydown", handleKeyDown);
        };
    }, [setSelectedChat]);

    if (!isLoaded) {
        return <LoadingPage />;
    }

    return (
        <SidebarProvider>
            <div className="flex h-dvh w-full">
                <Sidebar variant="floating">
                    <SidebarContent className="flex-1 overflow-hidden">
                        <ChatList
                            onChatSelect={handleChatSelect}
                            onCreateGroup={() => setShowCreateGroup(true)}
                            onSearchUsers={() => setShowUserSearch(true)}
                            selectedChatId={selectedChat?.id}
                            refreshTrigger={chatListRefresh}
                            onTotalUnreadChange={setTotalUnreadCount}
                            blockedUsers={blockedUsers}
                            onBlockUser={blockUser}
                            onUnblockUser={unblockUser}
                            onCloseChat={() => setSelectedChat(null)}
                        />
                    </SidebarContent>

                    <SidebarFooter className="pb-4 pt-0">
                        <UserFooter />
                    </SidebarFooter>
                </Sidebar>

                <SidebarInset
                    className="flex-1 bg-transparent! relative md:my-2 md:mr-2 md:border rounded-3xl overflow-hidden"
                    onDragEnter={handleDragEnter}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                >
                    {isDraggingOver && canDropImage && (
                        <div className="absolute inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm md:rounded-3xl p-6 pointer-events-none animate-in fade-in duration-150">
                            <div className="flex flex-col items-center justify-center gap-3 w-full h-full border-2 border-dashed border-primary/60 bg-primary/5 rounded-2xl p-8 text-center">
                                <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                                    <ImageIcon className="w-7 h-7" />
                                </div>
                                <div>
                                    <p className="text-base font-semibold text-foreground">Drop image to send</p>
                                    <p className="text-xs text-muted-foreground mt-1">
                                        Supports PNG, JPG, GIF, WebP up to 10MB
                                    </p>
                                </div>
                            </div>
                        </div>
                    )}
                    <ChatHeader
                        selectedChat={selectedChat}
                        onLeaveGroup={handleLeaveGroup}
                        onUpdateGroup={handleUpdateGroup}
                        onRemoveMember={handleRemoveMember}
                        onRefreshMembers={refreshMembers}
                        onSearch={setSearchQuery}
                        searchResultCount={searchResults.length}
                        currentSearchResultIndex={currentSearchResultIndex}
                        onNextSearchResult={handleNextSearchResult}
                        onPrevSearchResult={handlePrevSearchResult}
                        blockedUsers={blockedUsers}
                        onBlockUser={blockUser}
                        onUnblockUser={unblockUser}
                        onSelectChat={handleChatSelect}
                    />

                    <Messages
                        selectedChat={selectedChat}
                        messages={messages}
                        messagesLoading={messagesLoading}
                        currentUserId={user?.id}
                        messagesEndRef={messagesEndRef}
                        scrollAreaRef={scrollAreaRef}
                        onReaction={handleReaction}
                        onEditMessage={handleEditMessage}
                        onDeleteMessage={handleDeleteMessage}
                        onReplyMessage={handleReplyMessage}
                        onLoadMoreMessages={loadMoreMessages}
                        hasMoreMessages={hasMoreMessages}
                        loadingMoreMessages={loadingMoreMessages}
                        searchResults={searchResults}
                        currentSearchResultIndex={currentSearchResultIndex}
                        typingUsers={typingUsers}
                    />

                    {isChatBlocked ? (
                        <div className="p-4 border-t text-center text-muted-foreground bg-muted/30">
                            {blockedByUsers?.has(selectedChat?.otherUserId ?? "")
                                ? "You have been blocked by this user."
                                : "You have blocked this user."}
                        </div>
                    ) : (
                        <MessageInput
                            selectedChat={selectedChat}
                            input={input}
                            setInput={setInput}
                            onSendMessage={sendMessage}
                            onKeyPress={handleKeyPress}
                            onImageSent={handleImageSent}
                            editingMessage={editingMessage}
                            onSaveEdit={handleSaveEdit}
                            onCancelEdit={handleCancelEdit}
                            onTyping={handleTyping}
                            replyingToMessage={replyingToMessage}
                            onCancelReply={cancelReply}
                            droppedImage={droppedImage}
                            onDroppedImageHandled={handleDroppedImageHandled}
                        />
                    )}
                </SidebarInset>

                <ChatDialogs
                    showUserSearch={showUserSearch}
                    setShowUserSearch={setShowUserSearch}
                    showCreateGroup={showCreateGroup}
                    setShowCreateGroup={setShowCreateGroup}
                    onDirectChat={handleDirectChat}
                    onGroupCreated={handleGroupCreated}
                />
            </div>
            <Toaster />
        </SidebarProvider>
    );
}
