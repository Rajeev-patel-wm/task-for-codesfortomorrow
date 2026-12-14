import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { AppError } from "../utils/app-error.js";

export const authenticate: RequestHandler = (request, _response, next) => {
  const header = request.header("authorization");
  if (!header?.startsWith("Bearer ")) return next(new AppError(401, "UNAUTHENTICATED", "A bearer token is required"));
  if (!env.JWT_SECRET) return next(new AppError(500, "AUTH_CONFIGURATION_ERROR", "Authentication is not configured"));
  try {
    const payload = jwt.verify(header.slice(7), env.JWT_SECRET);
    if (typeof payload === "string" || typeof payload.sub !== "string") throw new Error("Token subject is missing");
    request.auth = { userId: payload.sub };
    return next();
  } catch {
    return next(new AppError(401, "UNAUTHENTICATED", "The bearer token is invalid or expired"));
  }
};
