import { Timestamp } from "firebase-admin/firestore";
import { AppError } from "./app-error.js";

interface CursorPayload {
  seconds: number;
  nanoseconds: number;
  id: string;
}

export function encodeCursor(timestamp: Timestamp, id: string): string {
  return Buffer.from(JSON.stringify({ seconds: timestamp.seconds, nanoseconds: timestamp.nanoseconds, id }), "utf8").toString("base64url");
}

export function decodeCursor(cursor: string): { timestamp: Timestamp; id: string } {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (!isCursorPayload(parsed)) throw new Error("Malformed cursor");
    return { timestamp: new Timestamp(parsed.seconds, parsed.nanoseconds), id: parsed.id };
  } catch {
    throw new AppError(400, "INVALID_CURSOR", "The pagination cursor is invalid");
  }
}

function isCursorPayload(value: unknown): value is CursorPayload {
  if (typeof value !== "object" || value === null) return false;
  const payload = value as Record<string, unknown>;
  return Number.isInteger(payload.seconds) && Number.isInteger(payload.nanoseconds) && typeof payload.id === "string" && payload.id.length > 0;
}
