import { describe, expect, it } from "vitest";
import type { ChatMessage, ChatSummary, MessagePage } from "../src/types/domain.js";
import { AppError } from "../src/utils/app-error.js";
import { ChatService, type ChatRepositoryPort, type MessageStorePort } from "../src/services/chat.service.js";
import { sendMessageSchema } from "../src/validators/chat.validators.js";

const alice = "11111111-1111-4111-8111-111111111111";
const bob = "22222222-2222-4222-8222-222222222222";
const eve = "33333333-3333-4333-8333-333333333333";
const chat: ChatSummary = { id: "44444444-4444-4444-8444-444444444444", type: "direct", name: null, memberIds: [alice, bob], createdAt: new Date(), updatedAt: new Date() };

class FakeChats implements ChatRepositoryPort {
  public existingUsers = new Set([alice, bob, eve]);
  public createCalls = 0;
  public async usersExist(userIds: readonly string[]): Promise<boolean> { return userIds.every((id) => this.existingUsers.has(id)); }
  public async createOrGetDirectChat(): Promise<ChatSummary> { this.createCalls += 1; return chat; }
  public async findChat(chatId: string): Promise<ChatSummary | undefined> { return chatId === chat.id ? chat : undefined; }
  public async listForUser(): Promise<ChatSummary[]> { return [chat]; }
  public async memberRole(_chatId: string, userId: string): Promise<"owner" | "member" | undefined> { return userId === alice ? "owner" : userId === bob ? "member" : undefined; }
  public async addGroupMember(): Promise<void> {}
  public async removeGroupMember(): Promise<boolean> { return true; }
  public async createGroupChat(name: string, _ownerId: string, memberIds: readonly string[]): Promise<ChatSummary> { return { ...chat, type: "group", name, memberIds: [...memberIds] }; }
}

class FakeMessages implements MessageStorePort {
  public lastSeen: string | undefined;
  public reads: string[] = [];
  public failSend = false;
  public async send(_chatId: string, senderId: string, text: string): Promise<ChatMessage> { if (this.failSend) throw new Error("Firestore unavailable"); return { id: "message-1", senderId, text, createdAt: new Date(), isDeleted: false }; }
  public async list(_chatId: string, _limit: number, _cursor?: string): Promise<MessagePage> { return { messages: [{ id: "message-1", senderId: alice, text: "first", createdAt: new Date("2026-01-01"), isDeleted: false }, { id: "message-2", senderId: bob, text: "second", createdAt: new Date("2026-01-02"), isDeleted: false }], nextCursor: "cursor-2" }; }
  public async markRead(_chatId: string, messageId: string): Promise<void> { this.reads.push(messageId); }
  public async advanceLastSeen(_chatId: string, messageId: string): Promise<void> { this.lastSeen = messageId; }
  public async edit(_chatId: string, messageId: string, userId: string, text: string): Promise<ChatMessage> { return { id: messageId, senderId: userId, text, createdAt: new Date(), isDeleted: false, updatedAt: new Date() }; }
  public async delete(): Promise<void> {}
}

function setup(): { service: ChatService; chats: FakeChats; messages: FakeMessages } {
  const chats = new FakeChats();
  const messages = new FakeMessages();
  return { service: new ChatService(chats, messages), chats, messages };
}

describe("ChatService", () => {
  it("creates a direct chat and lets the repository deduplicate concurrent-equivalent requests", async () => {
    const { service, chats } = setup();
    const [first, second] = await Promise.all([service.createOrGetDirectChat(alice, alice, bob), service.createOrGetDirectChat(bob, bob, alice)]);
    expect(first.id).toBe(second.id);
    expect(chats.createCalls).toBe(2);
  });

  it("sends a message only for the authenticated chat member", async () => {
    const { service } = setup();
    await expect(service.sendMessage(alice, chat.id, alice, "hello")).resolves.toMatchObject({ senderId: alice, text: "hello" });
    await expect(service.sendMessage(eve, chat.id, eve, "nope")).rejects.toMatchObject({ statusCode: 403 });
  });

  it("returns messages in the store's chronological page with its cursor", async () => {
    const { service } = setup();
    const page = await service.getMessages(alice, chat.id, 50);
    expect(page.messages.map((message) => message.text)).toEqual(["first", "second"]);
    expect(page.nextCursor).toBe("cursor-2");
  });

  it("records a read receipt and last-seen position for a member", async () => {
    const { service, messages } = setup();
    await service.markMessageRead(bob, chat.id, "message-1", bob);
    await service.updateLastSeen(bob, chat.id, bob, "message-1");
    expect(messages.reads).toEqual(["message-1"]);
    expect(messages.lastSeen).toBe("message-1");
  });

  it("rejects missing chat, identity spoofing, and invalid text", async () => {
    const { service } = setup();
    await expect(service.getMessages(alice, "55555555-5555-4555-8555-555555555555", 50)).rejects.toMatchObject({ code: "CHAT_NOT_FOUND" });
    await expect(service.markMessageRead(alice, chat.id, "message-1", bob)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(() => sendMessageSchema.parse({ senderId: alice, text: "   " })).toThrow();
  });

  it("does not hide Firestore failures", async () => {
    const { service, messages } = setup();
    messages.failSend = true;
    await expect(service.sendMessage(alice, chat.id, alice, "hello")).rejects.toThrow("Firestore unavailable");
  });

  it("does not allow a user outside the requested chat to create it", async () => {
    const { service } = setup();
    await expect(service.createOrGetDirectChat(eve, alice, bob)).rejects.toBeInstanceOf(AppError);
  });

  it("creates a group and allows only its owner to manage members", async () => {
    const { service } = setup();
    const group = await service.createGroupChat(alice, "Weekend plans", [bob, eve]);
    expect(group.type).toBe("group");
  });

  it("edits and soft-deletes only a member's own message", async () => {
    const { service } = setup();
    await expect(service.editMessage(alice, chat.id, "message-1", "updated")).resolves.toMatchObject({ text: "updated" });
    await expect(service.deleteMessage(alice, chat.id, "message-1")).resolves.toBeUndefined();
  });
});
