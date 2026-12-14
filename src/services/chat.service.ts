import type { ChatSummary, MessagePage } from "../types/domain.js";
import { AppError } from "../utils/app-error.js";
import type { ChatMessage } from "../types/domain.js";

export interface ChatRepositoryPort {
  usersExist(userIds: readonly string[]): Promise<boolean>;
  createOrGetDirectChat(userAId: string, userBId: string): Promise<ChatSummary>;
  findChat(chatId: string): Promise<ChatSummary | undefined>;
  listForUser(userId: string): Promise<ChatSummary[]>;
  memberRole(chatId: string, userId: string): Promise<"owner" | "member" | undefined>;
  addGroupMember(chatId: string, userId: string): Promise<void>;
  removeGroupMember(chatId: string, userId: string): Promise<boolean>;
  createGroupChat(name: string, ownerId: string, memberIds: readonly string[]): Promise<ChatSummary>;
}

export interface MessageStorePort {
  send(chatId: string, senderId: string, text: string, clientMessageId?: string): Promise<ChatMessage>;
  list(chatId: string, limit: number, cursor?: string): Promise<MessagePage>;
  markRead(chatId: string, messageId: string, userId: string): Promise<void>;
  advanceLastSeen(chatId: string, messageId: string, userId: string): Promise<void>;
  edit(chatId: string, messageId: string, userId: string, text: string): Promise<ChatMessage>;
  delete(chatId: string, messageId: string, userId: string): Promise<void>;
}

export class ChatService {
  public constructor(private readonly chats: ChatRepositoryPort, private readonly messages: MessageStorePort) {}

  public async createOrGetDirectChat(authenticatedUserId: string, userAId: string, userBId: string): Promise<ChatSummary> {
    if (authenticatedUserId !== userAId && authenticatedUserId !== userBId) throw new AppError(403, "FORBIDDEN", "You can only create chats that include you");
    if (userAId === userBId) throw new AppError(400, "INVALID_CHAT_MEMBERS", "A direct chat requires two different users");
    if (!await this.chats.usersExist([userAId, userBId])) throw new AppError(404, "USER_NOT_FOUND", "One or more users were not found");
    return this.chats.createOrGetDirectChat(userAId, userBId);
  }

  public async createGroupChat(authenticatedUserId: string, name: string, requestedMemberIds: readonly string[]): Promise<ChatSummary> {
    const memberIds = [...new Set([authenticatedUserId, ...requestedMemberIds])];
    if (memberIds.length < 3) throw new AppError(400, "INVALID_GROUP_MEMBERS", "A group chat needs at least three members");
    if (!await this.chats.usersExist(memberIds)) throw new AppError(404, "USER_NOT_FOUND", "One or more users were not found");
    return this.chats.createGroupChat(name, authenticatedUserId, memberIds);
  }

  public async sendMessage(authenticatedUserId: string, chatId: string, senderId: string, text: string, clientMessageId?: string) {
    this.requireIdentity(authenticatedUserId, senderId);
    await this.requireMembership(chatId, authenticatedUserId);
    return this.messages.send(chatId, senderId, text, clientMessageId);
  }

  public async getMessages(authenticatedUserId: string, chatId: string, limit: number, cursor?: string): Promise<MessagePage> {
    await this.requireMembership(chatId, authenticatedUserId);
    return this.messages.list(chatId, limit, cursor);
  }

  public async markMessageRead(authenticatedUserId: string, chatId: string, messageId: string, userId: string): Promise<void> {
    this.requireIdentity(authenticatedUserId, userId);
    await this.requireMembership(chatId, userId);
    await this.messages.markRead(chatId, messageId, userId);
  }

  public async updateLastSeen(authenticatedUserId: string, chatId: string, userId: string, messageId: string): Promise<void> {
    this.requireIdentity(authenticatedUserId, userId);
    await this.requireMembership(chatId, userId);
    await this.messages.advanceLastSeen(chatId, messageId, userId);
  }

  public async editMessage(authenticatedUserId: string, chatId: string, messageId: string, text: string): Promise<ChatMessage> {
    await this.requireMembership(chatId, authenticatedUserId);
    return this.messages.edit(chatId, messageId, authenticatedUserId, text);
  }

  public async deleteMessage(authenticatedUserId: string, chatId: string, messageId: string): Promise<void> {
    await this.requireMembership(chatId, authenticatedUserId);
    await this.messages.delete(chatId, messageId, authenticatedUserId);
  }

  public async addGroupMember(authenticatedUserId: string, chatId: string, userId: string): Promise<void> {
    const chat = await this.requireGroupOwner(chatId, authenticatedUserId);
    if (!await this.chats.usersExist([userId])) throw new AppError(404, "USER_NOT_FOUND", "User was not found");
    if (chat.memberIds.includes(userId)) throw new AppError(409, "ALREADY_A_MEMBER", "User is already a group member");
    await this.chats.addGroupMember(chatId, userId);
  }

  public async removeGroupMember(authenticatedUserId: string, chatId: string, userId: string): Promise<void> {
    const chat = await this.requireGroupOwner(chatId, authenticatedUserId);
    if (!chat.memberIds.includes(userId)) throw new AppError(404, "MEMBER_NOT_FOUND", "User is not a group member");
    if (userId === authenticatedUserId) throw new AppError(400, "OWNER_REMOVAL_NOT_ALLOWED", "The group owner cannot remove themselves");
    if (!await this.chats.removeGroupMember(chatId, userId)) throw new AppError(400, "MEMBER_REMOVAL_FAILED", "Only non-owner members can be removed");
  }

  public async listUserChats(authenticatedUserId: string, userId: string): Promise<ChatSummary[]> {
    this.requireIdentity(authenticatedUserId, userId);
    return this.chats.listForUser(userId);
  }

  private requireIdentity(authenticatedUserId: string, requestedUserId: string): void {
    if (authenticatedUserId !== requestedUserId) throw new AppError(403, "FORBIDDEN", "The requested user does not match the authenticated user");
  }

  private async requireMembership(chatId: string, userId: string): Promise<void> {
    const chat = await this.chats.findChat(chatId);
    if (!chat) throw new AppError(404, "CHAT_NOT_FOUND", "Chat was not found");
    if (!chat.memberIds.includes(userId)) throw new AppError(403, "FORBIDDEN", "You are not a member of this chat");
  }

  private async requireGroupOwner(chatId: string, userId: string): Promise<ChatSummary> {
    const chat = await this.chats.findChat(chatId);
    if (!chat) throw new AppError(404, "CHAT_NOT_FOUND", "Chat was not found");
    if (chat.type !== "group") throw new AppError(400, "NOT_A_GROUP_CHAT", "This operation requires a group chat");
    if (await this.chats.memberRole(chatId, userId) !== "owner") throw new AppError(403, "FORBIDDEN", "Only the group owner can manage members");
    return chat;
  }
}
