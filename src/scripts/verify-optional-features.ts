import "dotenv/config";
import jwt from "jsonwebtoken";
import { Pool } from "pg";

interface ApiResponse {
  data: Record<string, unknown>;
}

async function request(path: string, headers: Record<string, string>, init: RequestInit): Promise<ApiResponse> {
  const response = await fetch(`http://localhost:3000${path}`, { ...init, headers });
  if (!response.ok) {
    throw new Error(`${path} returned ${response.status}: ${await response.text()}`);
  }
  return response.json() as Promise<ApiResponse>;
}

async function verify(): Promise<void> {
  if (!process.env.DATABASE_URL || !process.env.JWT_SECRET) {
    throw new Error("DATABASE_URL and JWT_SECRET are required");
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    await pool.query(
      "INSERT INTO users(name, email) VALUES ($1, $2), ($3, $4) ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email",
      ["Charlie", "charlie.chat@example.com", "Dave", "dave.chat@example.com"],
    );
    const users = await pool.query<{ id: string; email: string }>(
      "SELECT id, email FROM users WHERE email = ANY($1::text[])",
      [["alice.chat@example.com", "bob.chat@example.com", "charlie.chat@example.com", "dave.chat@example.com"]],
    );
    const ids = Object.fromEntries(users.rows.map((user) => [user.email, user.id]));
    const aliceId = ids["alice.chat@example.com"];
    const bobId = ids["bob.chat@example.com"];
    const charlieId = ids["charlie.chat@example.com"];
    const daveId = ids["dave.chat@example.com"];
    if (!aliceId || !bobId || !charlieId || !daveId) throw new Error("Required test users were not found");

    const token = jwt.sign({}, process.env.JWT_SECRET, { subject: aliceId, expiresIn: "5m" });
    const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    const group = await request("/chat/group", headers, { method: "POST", body: JSON.stringify({ name: "Optional feature verification", memberIds: [bobId, charlieId] }) });
    const chatId = group.data.id;
    if (typeof chatId !== "string") throw new Error("Group creation did not return a chat ID");

    await request(`/chat/${chatId}/members`, headers, { method: "POST", body: JSON.stringify({ userId: daveId }) });
    const sent = await request(`/chat/${chatId}/message/send`, headers, { method: "POST", body: JSON.stringify({ senderId: aliceId, text: "Original optional message", clientMessageId: `optional-${Date.now()}` }) });
    const messageId = sent.data.id;
    if (typeof messageId !== "string") throw new Error("Message send did not return an ID");
    await request(`/chat/${chatId}/message/${messageId}`, headers, { method: "PATCH", body: JSON.stringify({ text: "Edited optional message" }) });
    await request(`/chat/${chatId}/message/${messageId}`, headers, { method: "DELETE" });
    await request(`/chat/${chatId}/members/${daveId}`, headers, { method: "DELETE" });
    console.info("Optional feature integration check passed");
  } finally {
    await pool.end();
  }
}

void verify();
