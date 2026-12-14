import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { errorMiddleware } from "./middleware/error.middleware.js";
import { notFound } from "./middleware/not-found.middleware.js";
import { requestTimeout } from "./middleware/request-timeout.middleware.js";
import { createChatRouter } from "./routes/chat.routes.js";
import type { ChatService } from "./services/chat.service.js";
import { logger } from "./utils/logger.js";

export function createApp(chatService: ChatService): express.Express {
  const app = express();
  app.disable("x-powered-by");
  app.use((request, response, next) => {
    const startedAt = Date.now();
    response.on("finish", () => logger.info({ method: request.method, path: request.path, statusCode: response.statusCode, durationMs: Date.now() - startedAt }, "Request completed"));
    next();
  });
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN ?? false }));
  app.use(express.json({ limit: "16kb" }));
  app.use(requestTimeout);
  app.get("/health", (_request, response) => response.status(200).json({ success: true, data: { status: "ok" } }));
  app.use(createChatRouter(chatService));
  app.use(notFound);
  app.use(errorMiddleware);
  return app;
}
