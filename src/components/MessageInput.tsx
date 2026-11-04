"use client";
import React, { useEffect, useRef, useState } from 'react';
import { Button } from "@/components/ui/button";
import { Send, Smile, Image as ImageIcon, X, Loader2, Reply } from "lucide-react";
import data from '@emoji-mart/data'
import Picker from '@emoji-mart/react'
import { useTheme } from 'next-themes';
import { useImageUpload, createImagePreview, revokeImagePreview } from '@/hooks/useImageUpload';
import { toast } from 'sonner';
import type { Message, MessageInputProps } from '@/types/global';
import { Textarea } from './ui/textarea';

interface LocalMessageInputProps extends Omit<MessageInputProps, 'sendMessage'> {
    onSendMessage: () => void;
    onKeyPress: (e: React.KeyboardEvent) => void;
    onImageSent?: (message: Message) => void; // Callback for when image is sent
    onTyping?: (isTyping: boolean) => void;
    editingMessage?: Message | null;
    onSaveEdit?: () => void;
    onCancelEdit?: () => void;
    droppedImage?: File | null;
    onDroppedImageHandled?: () => void;
}

export function MessageInput({
    selectedChat,
    input,
    setInput,
    onSendMessage,
    onKeyPress,
    onImageSent,
    onTyping,
    editingMessage,
    onSaveEdit,
    onCancelEdit,
    replyingToMessage,
    onCancelReply,
    droppedImage,
    onDroppedImageHandled
}: LocalMessageInputProps) {
    // Hooks must be called before any conditional returns
    const [showEmojiPicker, setShowEmojiPicker] = useState(false);
    const [selectedImage, setSelectedImage] = useState<File | null>(null);
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [isTextareaMinHeight, setIsTextareaMinHeight] = useState(true);
    const { theme } = useTheme();
    const { uploadImage, uploading, progress, error, clearError } = useImageUpload();
    const pickerContainerRef = useRef<HTMLDivElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const prevChatIdRef = useRef<string | null>(null);
    const minHeight = 40;

    // Auto-focus input on chat selection
    useEffect(() => {
        if (selectedChat && inputRef.current) {
            // Small timeout to ensure component is fully mounted/visible
            setTimeout(() => {
                inputRef.current?.focus();
            }, 10);
        }
    }, [selectedChat]);

    // Auto-focus input when replying to a message
    useEffect(() => {
        if (replyingToMessage && inputRef.current) {
            const timer = setTimeout(() => {
                inputRef.current?.focus();
            }, 100);
            return () => clearTimeout(timer);
        }
    }, [replyingToMessage]);

    // Handle Chat Switching (Load Drafts)
    useEffect(() => {
        if (!selectedChat) return;

        if (selectedChat.id !== prevChatIdRef.current) {
            if (!editingMessage) {
                const draft = localStorage.getItem(`chat_draft_${selectedChat.id}`);
                setInput(draft || '');
            }
            prevChatIdRef.current = selectedChat.id;
        }
    }, [selectedChat, editingMessage, setInput]);

    // Handle Textarea Auto-Resize & Save Drafts
    useEffect(() => {
        // Auto-resize
        if (inputRef.current) {
            inputRef.current.style.height = 'auto'; // Reset height to recalculate properly
            const newHeight = Math.min(inputRef.current.scrollHeight, 120);
            inputRef.current.style.height = `${newHeight}px`;
            setIsTextareaMinHeight(newHeight === minHeight);
        }

        // Save/Remove Draft
        if (selectedChat && prevChatIdRef.current === selectedChat.id && !editingMessage) {
            if (input.trim()) {
                localStorage.setItem(`chat_draft_${selectedChat.id}`, input);
            } else {
                localStorage.removeItem(`chat_draft_${selectedChat.id}`);
            }
        }
    }, [input, selectedChat, editingMessage]);

    const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        setInput(e.target.value);

        if (onTyping) {
            onTyping(true);

            if (typingTimeoutRef.current) {
                clearTimeout(typingTimeoutRef.current);
            }

            typingTimeoutRef.current = setTimeout(() => {
                onTyping(false);
            }, 2000);
        }
    };

    const handleEmojiSelect = (emoji: { native: string }) => {
        setInput(input + emoji.native);
        setShowEmojiPicker(false);
    };

    const selectImageFile = React.useCallback((file: File) => {
        if (!file.type.startsWith('image/')) {
            toast.error('Please select an image file');
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            toast.error('Image must be less than 10MB');
            return;
        }

        if (imagePreview) {
            revokeImagePreview(imagePreview);
        }

        setSelectedImage(file);
        setImagePreview(createImagePreview(file));
        clearError();

        setTimeout(() => {
            inputRef.current?.focus();
        }, 10);
    }, [imagePreview, clearError]);

    // Handle image dropped onto the chat window
    useEffect(() => {
        if (!droppedImage) return;
        if (!uploading && !editingMessage) {
            selectImageFile(droppedImage);
        }
        onDroppedImageHandled?.();
    }, [droppedImage, uploading, editingMessage, selectImageFile, onDroppedImageHandled]);

    const handleImageSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            selectImageFile(file);
        }
        // Reset file input
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
        if (uploading || editingMessage) return;

        const items = e.clipboardData?.items;
        if (!items) return;

        for (let i = 0; i < items.length; i++) {
            const item = items[i];
            if (item.type.startsWith('image/')) {
                const file = item.getAsFile();
                if (file) {
                    e.preventDefault();
                    const ext = file.type.split('/')[1] || 'png';
                    const namedFile = file.name && file.name !== 'image.png'
                        ? file
                        : new File([file], `pasted-image-${Date.now()}.${ext}`, { type: file.type });
                    selectImageFile(namedFile);
                    break;
                }
            }
        }
    };

    const handleRemoveImage = () => {
        if (imagePreview) {
            revokeImagePreview(imagePreview);
        }
        setSelectedImage(null);
        setImagePreview(null);
        clearError();
    };

    const handleSendImage = async () => {
        if (!selectedImage || !selectedChat) return;

        try {
            const result = await uploadImage(selectedImage, selectedChat.id, input.trim());

            if (result.success && result.message) {
                // Clear input and image
                setInput('');
                handleRemoveImage();

                // Notify parent component
                if (onImageSent) {
                    // Convert createdAt string to Date object to match Message interface
                    const messageWithDate: Message = {
                        ...result.message,
                        createdAt: new Date(result.message.createdAt)
                    } as Message;
                    onImageSent(messageWithDate);
                }

                toast.success('Image sent successfully!');
            } else {
                toast.error(result.error || 'Failed to send image');
            }
        } catch (error) {
            toast.error('Failed to send image');
            console.error('Image send error:', error);
        }
    };

    const handleSend = () => {
        if (editingMessage && onSaveEdit) {
            onSaveEdit();
        } else if (selectedImage) {
            handleSendImage();
        } else {
            onSendMessage();
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (input.trim() || selectedImage) {
                handleSend();
            }
        } else {
            // Typing event for page.tsx but ensure we don't trigger its custom 'Enter' action.
            if (e.key !== 'Enter') {
                onKeyPress(e as unknown as React.KeyboardEvent);
            }
        }
    };

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as Node;

            if (
                (pickerContainerRef.current && pickerContainerRef.current.contains(target)) ||
                (buttonRef.current && buttonRef.current.contains(target))
            ) {
                return;
            }
            setShowEmojiPicker(false);
        };
        if (showEmojiPicker) {
            document.addEventListener('mousedown', handleClickOutside);
        }
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [showEmojiPicker]);

    // Cleanup image preview on unmount
    useEffect(() => {
        return () => {
            if (imagePreview) {
                revokeImagePreview(imagePreview);
            }
        };
    }, [imagePreview]);

    // Show error toast
    useEffect(() => {
        if (error) {
            toast.error(error);
        }
    }, [error]);

    // Conditional return after all hooks
    if (!selectedChat) return null;

    return (
        <div className="flex flex-col space-y-2 absolute bottom-0 left-0 w-full">
            {/* Edit Mode Banner */}
            {editingMessage && (
                <div className="flex items-center justify-between p-3 bg-primary/10 backdrop-blur-md mx-3 rounded-lg">
                    <div className="flex flex-col">
                        <p className="text-sm font-medium">Editing message</p>
                        <p className="text-xs text-muted-foreground line-clamp-1">{editingMessage.content}</p>
                    </div>
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={onCancelEdit}
                        className="h-8"
                    >
                        Cancel
                    </Button>
                </div>
            )}

            {/* Reply Mode Banner */}
            {replyingToMessage && !editingMessage && (
                <div className="flex items-center justify-between p-2.5 bg-muted/70 backdrop-blur-md mx-3 rounded-xl">
                    <div className="flex items-center space-x-2 overflow-hidden min-w-0 pr-2">
                        <Reply className="h-4 w-4 text-primary shrink-0" />
                        <div className="flex flex-col min-w-0">
                            <p className="text-xs font-semibold text-primary truncate">Replying to {replyingToMessage.user}</p>
                            <p className="text-xs text-muted-foreground truncate">{replyingToMessage.content}</p>
                        </div>
                    </div>
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={onCancelReply}
                        className="h-7 w-7 p-0 rounded-full shrink-0 hover:bg-muted"
                    >
                        <X className="h-4 w-4" />
                    </Button>
                </div>
            )}

            {/* Image Preview */}
            {selectedImage && imagePreview && (
                <div className="flex items-center p-3 bg-muted/40 backdrop-blur-md rounded-lg mx-3">
                    <div className="relative">
                        <img
                            src={imagePreview}
                            alt="Preview"
                            className="w-16 h-16 object-cover rounded-md"
                        />
                        <Button
                            variant="destructive"
                            size="sm"
                            className="absolute -top-2 -right-2 w-6 h-6 rounded-full p-0 cursor-pointer"
                            onClick={handleRemoveImage}
                            disabled={uploading}
                        >
                            <X className="h-3 w-3" />
                        </Button>
                    </div>
                    <div className="ml-3 flex-1">
                        <p className="text-sm font-medium">{selectedImage.name}</p>
                        <p className="text-xs text-muted-foreground">
                            {(selectedImage.size / 1024 / 1024).toFixed(2)} MB
                        </p>
                        {uploading && (
                            <div className="mt-2">
                                <div className="flex items-center space-x-2">
                                    <div className="w-full bg-muted rounded-full h-2">
                                        <div
                                            className="bg-primary h-2 rounded-full transition-all"
                                            style={{ width: `${progress}%` }}
                                        />
                                    </div>
                                    <span className="text-xs">{progress}%</span>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Input Row */}
            <div className="relative flex items-end px-3 py-2 space-x-2">
                {/* Hidden file input */}
                <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleImageSelect}
                    disabled={uploading}
                />

                {/* Image Upload Button */}
                <Button
                    variant="outline"
                    size="icon"
                    className='rounded-full cursor-pointer bg-input/30! w-10 h-10'
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading || !!editingMessage}
                    title="Upload image"
                >
                    <ImageIcon className="h-5 w-5" />
                </Button>

                {/* Emoji Picker Button */}
                <Button
                    ref={buttonRef}
                    variant="outline"
                    size="icon"
                    className='rounded-full cursor-pointer bg-input/30! w-10 h-10'
                    onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                    disabled={uploading}
                >
                    <Smile className="h-5 w-5" />
                </Button>

                {/* Emoji Picker */}
                {showEmojiPicker ? (
                    <div ref={pickerContainerRef} className="absolute bottom-full shadow-md rounded-lg left-2 mb-2 z-50">
                        <Picker
                            data={data}
                            onEmojiSelect={handleEmojiSelect}
                            theme={theme}
                            previewPosition="none"
                        />
                    </div>
                ) : null}

                {/* Text Input */}
                <Textarea
                    ref={inputRef}
                    value={input}
                    onChange={handleInputChange}
                    onPaste={handlePaste}
                    placeholder={editingMessage ? "Edit your message..." : selectedImage ? "Add a caption..." : "Type a message..."}
                    onKeyDown={handleKeyDown}
                    rows={1}
                    className={`flex-1 min-h-[40px] max-h-[120px] py-[10px] px-4 rounded-[20px] text-sm ${isTextareaMinHeight ? 'bg-input/30' : 'bg-input/80'} dark:${isTextareaMinHeight ? 'bg-input/30' : 'bg-input/80'} focus-visible:ring-0 transition-all shadow-none border border-secondary-foreground/10 resize-none outline-none no-scrollbar`}
                    disabled={!selectedChat || uploading}
                />

                {/* Send Button */}
                <Button
                    onClick={handleSend}
                    disabled={(!input.trim() && !selectedImage) || !selectedChat || uploading}
                    className='rounded-full w-10 h-10 p-0 hover:scale-105 transition-all disabled:hover:scale-100 cursor-pointer'
                >
                    {uploading ? (
                        <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                        <Send className="h-5 w-5" />
                    )}
                </Button>
            </div>
        </div>
    );
}
