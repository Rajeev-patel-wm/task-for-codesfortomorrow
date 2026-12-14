import type { RequestHandler } from "express";
import { env } from "../config/env.js";
import { AppError } from "../utils/app-error.js";

export const requestTimeout: RequestHandler = (request, response, next) => {
  const timer = setTimeout(() => next(new AppError(503, "REQUEST_TIMEOUT", "Request timed out")), env.REQUEST_TIMEOUT_MS);
  response.on("finish", () => clearTimeout(timer));
  response.on("close", () => clearTimeout(timer));
  next();
};
