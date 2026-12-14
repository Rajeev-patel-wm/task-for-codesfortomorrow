import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { createChatController } from "../controllers/chat.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import type { ChatService } from "../services/chat.service.js";
import { asyncHandler } from "../utils/async-handler.js";

const writeLimiter = rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: "draft-7", legacyHeaders: false, message: { success: false, error: { code: "RATE_LIMITED", message: "Too many requests" } } });

export function createChatRouter(service: ChatService): Router {
  const controller = createChatController(service);
  const router = Router();
  router.use(authenticate);
  router.post("/chat/create", writeLimiter, asyncHandler(controller.createOrGet));
  router.post("/chat/group", writeLimiter, asyncHandler(controller.createGroup));
  router.post("/chat/:chatId/message/send", writeLimiter, asyncHandler(controller.sendMessage));
  router.get("/chat/:chatId/messages", asyncHandler(controller.getMessages));
  router.post("/chat/:chatId/message/:messageId/read", writeLimiter, asyncHandler(controller.markRead));
  router.post("/chat/:chatId/lastseen", writeLimiter, asyncHandler(controller.updateLastSeen));
  router.patch("/chat/:chatId/message/:messageId", writeLimiter, asyncHandler(controller.editMessage));
  router.delete("/chat/:chatId/message/:messageId", writeLimiter, asyncHandler(controller.deleteMessage));
  router.post("/chat/:chatId/members", writeLimiter, asyncHandler(controller.addMember));
  router.delete("/chat/:chatId/members/:userId", writeLimiter, asyncHandler(controller.removeMember));
  router.get("/user/:userId/chats", asyncHandler(controller.listUserChats));
  return router;
}
