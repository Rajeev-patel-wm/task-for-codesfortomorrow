import { z } from "zod";

const uuid = z.string().uuid();
const text = z.string().trim().min(1, "Text cannot be empty").max(5000, "Text cannot exceed 5000 characters");

export const createChatSchema = z.object({ userAId: uuid, userBId: uuid }).strict();
export const createGroupChatSchema = z.object({ name: z.string().trim().min(1).max(100), memberIds: z.array(uuid).min(2).max(100) }).strict();
export const sendMessageSchema = z.object({ senderId: uuid, text, clientMessageId: z.string().regex(/^[A-Za-z0-9_-]+$/).min(1).max(100).optional() }).strict();
export const editMessageSchema = z.object({ text }).strict();
export const memberSchema = z.object({ userId: uuid }).strict();
export const readMessageSchema = z.object({ userId: uuid }).strict();
export const lastSeenSchema = z.object({ userId: uuid, messageId: z.string().min(1).max(150) }).strict();
export const chatParamsSchema = z.object({ chatId: uuid });
export const messageParamsSchema = z.object({ chatId: uuid, messageId: z.string().min(1).max(150) });
export const userParamsSchema = z.object({ userId: uuid });
export const memberParamsSchema = z.object({ chatId: uuid, userId: uuid });
export const messagesQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50), cursor: z.string().min(1).max(500).optional() }).strict();
