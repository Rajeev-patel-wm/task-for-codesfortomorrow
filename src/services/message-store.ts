import type { Firestore } from "firebase-admin/firestore";
import { FieldPath, FieldValue, Timestamp } from "../firebase/firestore.js";
import type { ChatMessage, MessagePage } from "../types/domain.js";
import { decodeCursor, encodeCursor } from "../utils/cursor.js";
import { AppError } from "../utils/app-error.js";

interface MessageDocument { senderId: string; text: string; createdAt: Timestamp; updatedAt?: Timestamp; deletedAt?: Timestamp; deletedBy?: string; isDeleted?: boolean; }
interface LastSeenDocument { messageId: string; messageCreatedAt: Timestamp; }

export class MessageStore {
  public constructor(private readonly firestore: Firestore) {}

  public async send(chatId: string, senderId: string, text: string, clientMessageId?: string): Promise<ChatMessage> {
    const messages = this.firestore.collection("chats").doc(chatId).collection("messages");
    const reference = clientMessageId ? messages.doc(`${senderId}_${clientMessageId}`) : messages.doc();
    try {
      await reference.create({ senderId, text, createdAt: FieldValue.serverTimestamp() });
    } catch (error: unknown) {
      if (!isAlreadyExistsError(error)) throw error;
    }
    const snapshot = await reference.get();
    return this.toMessage(snapshot.id, snapshot.data() as MessageDocument);
  }

  public async list(chatId: string, limit: number, cursor?: string): Promise<MessagePage> {
    let query = this.firestore.collection("chats").doc(chatId).collection("messages").orderBy("createdAt", "asc").orderBy(FieldPath.documentId(), "asc").limit(limit + 1);
    if (cursor) {
      const decoded = decodeCursor(cursor);
      query = query.startAfter(decoded.timestamp, decoded.id);
    }
    const snapshot = await query.get();
    const page = snapshot.docs.slice(0, limit);
    const last = page.at(-1);
    return {
      messages: page.map((document) => this.toMessage(document.id, document.data() as MessageDocument)),
      nextCursor: snapshot.docs.length > limit && last ? encodeCursor((last.data() as MessageDocument).createdAt, last.id) : null,
    };
  }

  public async markRead(chatId: string, messageId: string, userId: string): Promise<void> {
    const messageReference = this.messageReference(chatId, messageId);
    const message = await messageReference.get();
    if (!message.exists) throw new AppError(404, "MESSAGE_NOT_FOUND", "Message was not found");
    await messageReference.collection("readReceipts").doc(userId).set({ readAt: FieldValue.serverTimestamp() }, { merge: true });
  }

  public async edit(chatId: string, messageId: string, userId: string, text: string): Promise<ChatMessage> {
    const reference = this.messageReference(chatId, messageId);
    const message = await reference.get();
    if (!message.exists) throw new AppError(404, "MESSAGE_NOT_FOUND", "Message was not found");
    const data = message.data() as MessageDocument;
    if (data.senderId !== userId) throw new AppError(403, "FORBIDDEN", "Only the sender can edit this message");
    if (data.isDeleted) throw new AppError(409, "MESSAGE_DELETED", "A deleted message cannot be edited");
    await reference.update({ text, updatedAt: FieldValue.serverTimestamp() });
    return this.toMessage(reference.id, (await reference.get()).data() as MessageDocument);
  }

  public async delete(chatId: string, messageId: string, userId: string): Promise<void> {
    const reference = this.messageReference(chatId, messageId);
    const message = await reference.get();
    if (!message.exists) throw new AppError(404, "MESSAGE_NOT_FOUND", "Message was not found");
    const data = message.data() as MessageDocument;
    if (data.senderId !== userId) throw new AppError(403, "FORBIDDEN", "Only the sender can delete this message");
    await reference.update({ text: "Message deleted", isDeleted: true, deletedAt: FieldValue.serverTimestamp(), deletedBy: userId, updatedAt: FieldValue.serverTimestamp() });
  }

  public async advanceLastSeen(chatId: string, messageId: string, userId: string): Promise<void> {
    const messageReference = this.messageReference(chatId, messageId);
    const lastSeenReference = this.firestore.collection("chats").doc(chatId).collection("lastSeen").doc(userId);
    await this.firestore.runTransaction(async (transaction) => {
      const messageSnapshot = await transaction.get(messageReference);
      if (!messageSnapshot.exists) throw new AppError(404, "MESSAGE_NOT_FOUND", "Message was not found");
      const message = messageSnapshot.data() as MessageDocument;
      const previousSnapshot = await transaction.get(lastSeenReference);
      const previous = previousSnapshot.data() as LastSeenDocument | undefined;
      if (previous && this.comesBefore(message.createdAt, messageId, previous.messageCreatedAt, previous.messageId)) return;
      transaction.set(lastSeenReference, { messageId, messageCreatedAt: message.createdAt, updatedAt: FieldValue.serverTimestamp() });
    });
  }

  private messageReference(chatId: string, messageId: string) {
    return this.firestore.collection("chats").doc(chatId).collection("messages").doc(messageId);
  }

  private toMessage(id: string, data: MessageDocument): ChatMessage {
    if (!data?.createdAt || typeof data.senderId !== "string" || typeof data.text !== "string") throw new AppError(503, "MESSAGE_STORE_ERROR", "Message data is incomplete");
    return { id, senderId: data.senderId, text: data.text, createdAt: data.createdAt.toDate(), isDeleted: data.isDeleted ?? false, ...(data.updatedAt ? { updatedAt: data.updatedAt.toDate() } : {}), ...(data.deletedAt ? { deletedAt: data.deletedAt.toDate() } : {}) };
  }

  private comesBefore(leftTime: Timestamp, leftId: string, rightTime: Timestamp, rightId: string): boolean {
    if (leftTime.seconds !== rightTime.seconds) return leftTime.seconds < rightTime.seconds;
    if (leftTime.nanoseconds !== rightTime.nanoseconds) return leftTime.nanoseconds < rightTime.nanoseconds;
    return leftId < rightId;
  }
}

function isAlreadyExistsError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code: unknown }).code === 6;
}
