import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { env } from "../config/env.js";
import { logger } from "../utils/logger.js";
import { AppError } from "../utils/app-error.js";

export const errorMiddleware: ErrorRequestHandler = (error: unknown, request, response, _next) => {
  if (error instanceof ZodError) {
    return response.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Invalid request", details: error.flatten() } });
  }
  if (error instanceof AppError) {
    return response.status(error.statusCode).json({ success: false, error: { code: error.code, message: error.message } });
  }
  logger.error({ error, method: request.method, path: request.path }, "Unhandled request error");
  return response.status(500).json({ success: false, error: { code: "INTERNAL_ERROR", message: env.NODE_ENV === "production" ? "An unexpected error occurred" : "An unexpected error occurred. Check server logs." } });
};
