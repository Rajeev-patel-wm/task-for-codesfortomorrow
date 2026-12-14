import { cert, getApps, initializeApp } from "firebase-admin/app";
import { readFileSync } from "node:fs";
import path from "node:path";
import { FieldPath, FieldValue, getFirestore, Timestamp, type Firestore } from "firebase-admin/firestore";
import type { ServiceAccount } from "firebase-admin";
import { env, requireFirebaseCredentials } from "../config/env.js";

export function getFirestoreClient(): Firestore {
  if (getApps().length === 0) {
    const credential = env.FIREBASE_SERVICE_ACCOUNT_PATH
      ? cert(JSON.parse(readFileSync(path.resolve(env.FIREBASE_SERVICE_ACCOUNT_PATH), "utf8")) as ServiceAccount)
      : (() => {
        const config = requireFirebaseCredentials();
        return cert({ projectId: config.FIREBASE_PROJECT_ID, clientEmail: config.FIREBASE_CLIENT_EMAIL, privateKey: config.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n") });
      })();
    initializeApp({ credential });
  }
  return getFirestore();
}

export { FieldPath, FieldValue, Timestamp };
export type { Firestore };
