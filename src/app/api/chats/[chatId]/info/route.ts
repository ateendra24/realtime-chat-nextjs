import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { db } from '@/db';
import { chats, chatParticipants, messages, messageAttachments } from '@/db/schema';
import { eq, and, isNull, desc, ilike, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

const URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`\[\]]+/gi;

export async function GET(
    _request: NextRequest,
    context: { params: Promise<{ chatId: string }> }
) {
    try {
        const { userId } = await auth();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { chatId } = await context.params;

        // Verify chat exists and user is an active participant
        const [chatRecord, currentParticipant] = await Promise.all([
            db.query.chats.findFirst({
                where: eq(chats.id, chatId),
                columns: { id: true, type: true, createdAt: true },
            }),
            db.query.chatParticipants.findFirst({
                where: and(
                    eq(chatParticipants.chatId, chatId),
                    eq(chatParticipants.userId, userId),
                    isNull(chatParticipants.leftAt)
                ),
                columns: { id: true },
            }),
        ]);

        if (!chatRecord) {
            return NextResponse.json({ error: 'Chat not found' }, { status: 404 });
        }

        if (!currentParticipant) {
            return NextResponse.json({ error: 'Access denied' }, { status: 403 });
        }

        // Find the other user in this direct chat
        const otherParticipant = await db.query.chatParticipants.findFirst({
            where: and(
                eq(chatParticipants.chatId, chatId),
                ne(chatParticipants.userId, userId)
            ),
            columns: { userId: true },
        });

        const otherUserId = otherParticipant?.userId;
        const otherP = alias(chatParticipants, 'other_participant');

        // Run all 3 lightweight queries in parallel
        const [mediaRows, linkMessageRows, mutualGroupRows] = await Promise.all([
            // 1. Shared Media (latest 30 images)
            db.select({
                id: messageAttachments.id,
                fileName: messageAttachments.fileName,
                fileSize: messageAttachments.fileSize,
                mimeType: messageAttachments.mimeType,
                width: messageAttachments.width,
                height: messageAttachments.height,
                content: messages.content,
                createdAt: messages.createdAt,
            })
                .from(messageAttachments)
                .innerJoin(messages, eq(messageAttachments.messageId, messages.id))
                .where(
                    and(
                        eq(messages.chatId, chatId),
                        eq(messages.isDeleted, false),
                        eq(messages.type, 'image')
                    )
                )
                .orderBy(desc(messages.createdAt))
                .limit(30),

            // 2. Candidate messages containing URLs (latest 50)
            db.select({
                id: messages.id,
                content: messages.content,
                createdAt: messages.createdAt,
            })
                .from(messages)
                .where(
                    and(
                        eq(messages.chatId, chatId),
                        eq(messages.isDeleted, false),
                        ilike(messages.content, '%http%')
                    )
                )
                .orderBy(desc(messages.createdAt))
                .limit(50),

            // 3. Mutual Groups (active groups where both users are current members)
            otherUserId
                ? db.select({
                    id: chats.id,
                    name: chats.name,
                    description: chats.description,
                    avatarUrl: chats.avatarUrl,
                    createdAt: chats.createdAt,
                    updatedAt: chats.updatedAt,
                    role: chatParticipants.role,
                    memberCount: sql<number>`(
                        SELECT COUNT(*)::int FROM chat_participants cp
                        WHERE cp.chat_id = ${chats.id} AND cp.left_at IS NULL
                    )`,
                })
                    .from(chats)
                    .innerJoin(
                        chatParticipants,
                        and(
                            eq(chatParticipants.chatId, chats.id),
                            eq(chatParticipants.userId, userId),
                            isNull(chatParticipants.leftAt)
                        )
                    )
                    .innerJoin(
                        otherP,
                        and(
                            eq(otherP.chatId, chats.id),
                            eq(otherP.userId, otherUserId),
                            isNull(otherP.leftAt)
                        )
                    )
                    .where(
                        and(
                            eq(chats.type, 'group'),
                            eq(chats.isActive, true)
                        )
                    )
                    .orderBy(desc(chats.lastMessageAt), desc(chats.createdAt))
                    .limit(20)
                : Promise.resolve([]),
        ]);

        // Extract and validate URLs from candidate messages
        const sharedLinks: Array<{
            id: string;
            url: string;
            domain: string;
            createdAt: Date;
        }> = [];
        const seenUrls = new Set<string>();

        for (const msg of linkMessageRows) {
            const matches = msg.content.match(URL_REGEX);
            if (!matches) continue;

            for (const rawUrl of matches) {
                const cleaned = rawUrl.replace(/[.,!?;:)]+$/, '');
                if (seenUrls.has(cleaned)) continue;

                try {
                    const parsed = new URL(cleaned);
                    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
                        seenUrls.add(cleaned);
                        sharedLinks.push({
                            id: `${msg.id}-${sharedLinks.length}`,
                            url: cleaned,
                            domain: parsed.hostname.replace(/^www\./, ''),
                            createdAt: msg.createdAt,
                        });
                        if (sharedLinks.length >= 30) break;
                    }
                } catch {
                    // Ignore malformed URLs
                }
            }
            if (sharedLinks.length >= 30) break;
        }

        return NextResponse.json({
            chatCreatedAt: chatRecord.createdAt,
            sharedMedia: mediaRows,
            sharedLinks,
            mutualGroups: mutualGroupRows,
        });
    } catch (error) {
        console.error('Error fetching direct chat info:', error);
        return NextResponse.json(
            { error: 'Internal server error' },
            { status: 500 }
        );
    }
}
