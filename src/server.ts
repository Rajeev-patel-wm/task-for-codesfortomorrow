import http from "node:http";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { closePool, getPool } from "./database/pool.js";
import { getFirestoreClient } from "./firebase/firestore.js";
import { ChatRepository } from "./repositories/chat.repository.js";
import { ChatService } from "./services/chat.service.js";
import { MessageStore } from "./services/message-store.js";
import { logger } from "./utils/logger.js";

const service = new ChatService(new ChatRepository(getPool()), new MessageStore(getFirestoreClient()));
const server = http.createServer(createApp(service));

server.listen(env.PORT, () => logger.info({ port: env.PORT }, "Chat backend listening"));

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "Shutting down");
  server.close(async () => {
    await closePool();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.once("SIGTERM", () => void shutdown("SIGTERM"));
process.once("SIGINT", () => void shutdown("SIGINT"));
