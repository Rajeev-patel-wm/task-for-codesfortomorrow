import "dotenv/config";
import { z } from "zod";

const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1).optional(),
  CORS_ORIGIN: z.string().url().optional(),
  JWT_SECRET: z.string().min(32).optional(),
  FIREBASE_PROJECT_ID: z.string().min(1).optional(),
  FIREBASE_CLIENT_EMAIL: z.string().email().optional(),
  FIREBASE_PRIVATE_KEY: z.string().min(1).optional(),
  FIREBASE_SERVICE_ACCOUNT_PATH: z.string().min(1).optional(),
  FIRESTORE_EMULATOR_HOST: z.string().optional(),
  REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
});

const parsedEnvironment = environmentSchema.safeParse(process.env);

if (!parsedEnvironment.success) {
  throw new Error(`Invalid environment configuration: ${parsedEnvironment.error.message}`);
}

export const env = parsedEnvironment.data;

export interface RuntimeConfiguration {
  DATABASE_URL: string;
  JWT_SECRET: string;
  FIREBASE_PROJECT_ID: string;
  FIREBASE_CLIENT_EMAIL: string;
  FIREBASE_PRIVATE_KEY: string;
}

function requireValues(keys: readonly (keyof RuntimeConfiguration)[]): RuntimeConfiguration {
  const missing = keys.filter((key) => !env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  }
  return { DATABASE_URL: env.DATABASE_URL!, JWT_SECRET: env.JWT_SECRET!, FIREBASE_PROJECT_ID: env.FIREBASE_PROJECT_ID!, FIREBASE_CLIENT_EMAIL: env.FIREBASE_CLIENT_EMAIL!, FIREBASE_PRIVATE_KEY: env.FIREBASE_PRIVATE_KEY! };
}

export function requireDatabaseUrl(): string {
  return requireValues(["DATABASE_URL"]).DATABASE_URL;
}

export function requireRuntimeConfiguration(): RuntimeConfiguration {
  return requireValues(["DATABASE_URL", "JWT_SECRET", "FIREBASE_PROJECT_ID", "FIREBASE_CLIENT_EMAIL", "FIREBASE_PRIVATE_KEY"]);
}

export function requireFirebaseCredentials(): Pick<RuntimeConfiguration, "FIREBASE_PROJECT_ID" | "FIREBASE_CLIENT_EMAIL" | "FIREBASE_PRIVATE_KEY"> {
  const config = requireValues(["FIREBASE_PROJECT_ID", "FIREBASE_CLIENT_EMAIL", "FIREBASE_PRIVATE_KEY"]);
  return { FIREBASE_PROJECT_ID: config.FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL: config.FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY: config.FIREBASE_PRIVATE_KEY };
}
