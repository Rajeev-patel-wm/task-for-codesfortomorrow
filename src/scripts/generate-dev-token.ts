import jwt from "jsonwebtoken";
import { z } from "zod";
import { env } from "../config/env.js";

const userId = z.string().uuid().parse(process.argv[2]);

if (!env.JWT_SECRET) {
  throw new Error("JWT_SECRET is missing from .env");
}

const token = jwt.sign({}, env.JWT_SECRET, { subject: userId, expiresIn: "1h" });
console.info(token);
