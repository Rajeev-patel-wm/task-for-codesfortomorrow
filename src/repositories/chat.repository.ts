import type { Pool, PoolClient } from "pg";
import type { ChatSummary } from "../types/domain.js";

interface ChatRow { id: string; type: "direct" | "group"; name: string | null; created_at: Date; updated_at: Date; }
interface MemberRow { user_id: string; role: "owner" | "member"; }

export class ChatRepository {
  public constructor(private readonly pool: Pool) {}

  public async usersExist(userIds: readonly string[]): Promise<boolean> {
    const result = await this.pool.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM users WHERE id = ANY($1::uuid[])", [userIds]);
    return Number(result.rows[0]?.count) === userIds.length;
  }

  public async createOrGetDirectChat(userAId: string, userBId: string): Promise<ChatSummary> {
    const key = [userAId, userBId].sort().join(":");
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const inserted = await client.query<ChatRow>("INSERT INTO chats(type, direct_chat_key) VALUES ('direct', $1) ON CONFLICT (direct_chat_key) DO NOTHING RETURNING id, type, name, created_at, updated_at", [key]);
      let chat: ChatRow;
      if (inserted.rows[0]) {
        chat = inserted.rows[0];
        await client.query("INSERT INTO chat_members(chat_id, user_id) VALUES ($1, $2), ($1, $3)", [chat.id, userAId, userBId]);
      } else {
        const found = await client.query<ChatRow>("SELECT id, type, name, created_at, updated_at FROM chats WHERE direct_chat_key = $1 FOR KEY SHARE", [key]);
        chat = found.rows[0] as ChatRow;
      }
      await client.query("COMMIT");
      return this.toSummary(chat, await this.memberIds(chat.id, client));
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  public async createGroupChat(name: string, ownerId: string, memberIds: readonly string[]): Promise<ChatSummary> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const created = await client.query<ChatRow>("INSERT INTO chats(type, name) VALUES ('group', $1) RETURNING id, type, name, created_at, updated_at", [name]);
      const chat = created.rows[0] as ChatRow;
      await client.query("INSERT INTO chat_members(chat_id, user_id, role) SELECT $1, member.user_id, CASE WHEN member.user_id = $2::uuid THEN 'owner' ELSE 'member' END FROM unnest($3::uuid[]) AS member(user_id)", [chat.id, ownerId, memberIds]);
      await client.query("COMMIT");
      return this.toSummary(chat, await this.memberIds(chat.id, client));
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  public async findChat(chatId: string): Promise<ChatSummary | undefined> {
    const chat = await this.pool.query<ChatRow>("SELECT id, type, name, created_at, updated_at FROM chats WHERE id = $1", [chatId]);
    const row = chat.rows[0];
    if (!row) return undefined;
    return this.toSummary(row, await this.memberIds(row.id));
  }

  public async memberRole(chatId: string, userId: string): Promise<"owner" | "member" | undefined> {
    const result = await this.pool.query<MemberRow>("SELECT user_id, role FROM chat_members WHERE chat_id = $1 AND user_id = $2", [chatId, userId]);
    return result.rows[0]?.role;
  }

  public async addGroupMember(chatId: string, userId: string): Promise<void> {
    await this.pool.query("INSERT INTO chat_members(chat_id, user_id, role) VALUES ($1, $2, 'member') ON CONFLICT (chat_id, user_id) DO NOTHING", [chatId, userId]);
  }

  public async removeGroupMember(chatId: string, userId: string): Promise<boolean> {
    const result = await this.pool.query("DELETE FROM chat_members WHERE chat_id = $1 AND user_id = $2 AND role = 'member'", [chatId, userId]);
    return result.rowCount === 1;
  }

  public async isMember(chatId: string, userId: string): Promise<boolean> {
    const result = await this.pool.query("SELECT 1 FROM chat_members WHERE chat_id = $1 AND user_id = $2", [chatId, userId]);
    return result.rowCount === 1;
  }

  public async listForUser(userId: string): Promise<ChatSummary[]> {
    const chats = await this.pool.query<ChatRow>("SELECT c.id, c.type, c.name, c.created_at, c.updated_at FROM chats c INNER JOIN chat_members mine ON mine.chat_id = c.id WHERE mine.user_id = $1 ORDER BY c.updated_at DESC", [userId]);
    return Promise.all(chats.rows.map(async (chat) => this.toSummary(chat, await this.memberIds(chat.id))));
  }

  private async memberIds(chatId: string, client: Pool | PoolClient = this.pool): Promise<string[]> {
    const members = await client.query<MemberRow>("SELECT user_id, role FROM chat_members WHERE chat_id = $1 ORDER BY user_id", [chatId]);
    return members.rows.map((member) => member.user_id);
  }

  private toSummary(row: ChatRow, memberIds: string[]): ChatSummary {
    return { id: row.id, type: row.type, name: row.name, memberIds, createdAt: row.created_at, updatedAt: row.updated_at };
  }
}
