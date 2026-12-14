import type { Request, Response } from "express";
import type { ChatService } from "../services/chat.service.js";
import { AppError } from "../utils/app-error.js";
import { chatParamsSchema, createChatSchema, createGroupChatSchema, editMessageSchema, lastSeenSchema, memberParamsSchema, memberSchema, messageParamsSchema, messagesQuerySchema, readMessageSchema, sendMessageSchema, userParamsSchema } from "../validators/chat.validators.js";

function authenticatedUserId(request: Request): string {
  if (!request.auth) throw new AppError(401, "UNAUTHENTICATED", "A bearer token is required");
  return request.auth.userId;
}

export function createChatController(service: ChatService) {
  return {
    createOrGet: async (request: Request, response: Response): Promise<void> => {
      const body = createChatSchema.parse(request.body);
      const chat = await service.createOrGetDirectChat(authenticatedUserId(request), body.userAId, body.userBId);
      response.status(200).json({ success: true, data: { chatId: chat.id } });
    },
    createGroup: async (request: Request, response: Response): Promise<void> => {
      const body = createGroupChatSchema.parse(request.body);
      const chat = await service.createGroupChat(authenticatedUserId(request), body.name, body.memberIds);
      response.status(201).json({ success: true, data: chat });
    },
    sendMessage: async (request: Request, response: Response): Promise<void> => {
      const { chatId } = chatParamsSchema.parse(request.params);
      const body = sendMessageSchema.parse(request.body);
      const message = await service.sendMessage(authenticatedUserId(request), chatId, body.senderId, body.text, body.clientMessageId);
      response.status(201).json({ success: true, data: message });
    },
    getMessages: async (request: Request, response: Response): Promise<void> => {
      const { chatId } = chatParamsSchema.parse(request.params);
      const query = messagesQuerySchema.parse(request.query);
      const page = await service.getMessages(authenticatedUserId(request), chatId, query.limit, query.cursor);
      response.status(200).json({ success: true, data: page });
    },
    markRead: async (request: Request, response: Response): Promise<void> => {
      const { chatId, messageId } = messageParamsSchema.parse(request.params);
      const body = readMessageSchema.parse(request.body);
      await service.markMessageRead(authenticatedUserId(request), chatId, messageId, body.userId);
      response.status(200).json({ success: true, data: { messageId, read: true } });
    },
    updateLastSeen: async (request: Request, response: Response): Promise<void> => {
      const { chatId } = chatParamsSchema.parse(request.params);
      const body = lastSeenSchema.parse(request.body);
      await service.updateLastSeen(authenticatedUserId(request), chatId, body.userId, body.messageId);
      response.status(200).json({ success: true, data: { messageId: body.messageId, updated: true } });
    },
    editMessage: async (request: Request, response: Response): Promise<void> => {
      const { chatId, messageId } = messageParamsSchema.parse(request.params);
      const body = editMessageSchema.parse(request.body);
      const message = await service.editMessage(authenticatedUserId(request), chatId, messageId, body.text);
      response.status(200).json({ success: true, data: message });
    },
    deleteMessage: async (request: Request, response: Response): Promise<void> => {
      const { chatId, messageId } = messageParamsSchema.parse(request.params);
      await service.deleteMessage(authenticatedUserId(request), chatId, messageId);
      response.status(200).json({ success: true, data: { messageId, deleted: true } });
    },
    addMember: async (request: Request, response: Response): Promise<void> => {
      const { chatId } = chatParamsSchema.parse(request.params);
      const body = memberSchema.parse(request.body);
      await service.addGroupMember(authenticatedUserId(request), chatId, body.userId);
      response.status(201).json({ success: true, data: { userId: body.userId, added: true } });
    },
    removeMember: async (request: Request, response: Response): Promise<void> => {
      const { chatId, userId } = memberParamsSchema.parse(request.params);
      await service.removeGroupMember(authenticatedUserId(request), chatId, userId);
      response.status(200).json({ success: true, data: { userId, removed: true } });
    },
    listUserChats: async (request: Request, response: Response): Promise<void> => {
      const { userId } = userParamsSchema.parse(request.params);
      const chats = await service.listUserChats(authenticatedUserId(request), userId);
      response.status(200).json({ success: true, data: chats });
    },
  };
}
