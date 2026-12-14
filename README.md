# Production-Ready Chat Backend

Node.js + TypeScript chat backend for the Codes For Tomorrow machine task. PostgreSQL holds users and chat membership; Firebase Firestore holds messages, read receipts, and last-seen positions.

## API testing

For a beginner-friendly Thunder Client walkthrough covering all mandatory and optional APIs, see [TESTING_API.md](TESTING_API.md).

## Stack and architecture

- Node.js 20+, TypeScript strict mode, Express
- PostgreSQL 16+, Firebase Admin SDK / Cloud Firestore
- Zod, Helmet, CORS, rate limiting, Pino, Vitest

Request flow is `routes → controllers → services → repositories/stores`. Controllers only handle HTTP. `ChatService` enforces identity and membership. `ChatRepository` uses PostgreSQL for relational data, while `MessageStore` writes Firestore. A PostgreSQL chat UUID is the Firestore chat document ID, connecting the two stores without duplicating messages in SQL.

PostgreSQL was selected for transactions, foreign keys, unique constraints and pooling. Firestore is suited to independently growing message history and cursor-based timeline reads.

## Data design

```text
users(id, name, email, created_at, updated_at)
chats(id, type, direct_chat_key, created_at, updated_at)
chat_members(id, chat_id, user_id, joined_at)
```

`users.email`, `chats.direct_chat_key`, and `(chat_members.chat_id, chat_members.user_id)` are unique. A direct-chat key is the two sorted user UUIDs; its unique constraint handles concurrent create requests safely.

```text
chats/{chatId}/messages/{messageId}
  senderId, text, createdAt
chats/{chatId}/messages/{messageId}/readReceipts/{userId}
  readAt
chats/{chatId}/lastSeen/{userId}
  messageId, messageCreatedAt, updatedAt
```

Messages order by Firestore `createdAt ASC, documentId ASC`; document ID deterministically breaks timestamp ties. Cursor pagination encodes both values. An optional `clientMessageId` makes same-sender message retries idempotent. Last-seen updates use a Firestore transaction, so an old message cannot move a user backwards.

## Installation

### Prerequisites

Install [Node.js 20 LTS](https://nodejs.org/), [PostgreSQL 16](https://www.postgresql.org/download/windows/), and create a Firebase project with Cloud Firestore enabled. Verify in a new PowerShell window:

```powershell
node --version
npm.cmd --version
psql --version
```

`psql` is not available on this machine currently; after installing PostgreSQL, ensure its `bin` directory is in `PATH` and remember the `postgres` password.

### Application and database

```powershell
cd C:\Users\Windows 11\codesfortomorrowtask
npm.cmd install
Copy-Item .env.example .env
psql -U postgres -c "CREATE DATABASE chat_backend;"
```

Edit `.env` and set:

```env
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/chat_backend
JWT_SECRET=replace-with-a-long-random-secret-at-least-32-characters
```

Apply migrations and optionally create two manual testing users:

```powershell
npm.cmd run migrate
psql "postgresql://postgres:YOUR_PASSWORD@localhost:5432/chat_backend" -c "INSERT INTO users(name,email) VALUES ('Alice','alice@example.com'), ('Bob','bob@example.com') RETURNING id,name,email;"
```

### Firebase

1. Firebase Console → select/create project → **Build → Firestore Database → Create database**.
2. Project settings → **Service accounts** → **Generate new private key**.
3. Move the downloaded JSON file into this project folder and rename it exactly to `firebase-service-account.json`.
4. Keep this line in `.env`:

```env
FIREBASE_SERVICE_ACCOUNT_PATH=./firebase-service-account.json
```

Do not commit the downloaded JSON key or `.env`; both are ignored. Use platform-managed secrets in production.

### Authentication

The brief has no login API, so none is invented. Every endpoint requires `Authorization: Bearer <JWT>`, with the PostgreSQL user UUID in JWT `sub`. Set `JWT_SECRET` above and have the actual identity provider sign tokens using that secret (or later replace the verifier with your provider’s public-key verifier). `senderId` and `userId` must match `sub`, so bodies are never trusted by themselves.

### Run and verify

```powershell
npm.cmd run dev
npm.cmd run build
npm.cmd test
npm.cmd run lint
Invoke-RestMethod http://localhost:3000/health
```

## API

All responses are `{ "success": true, "data": ... }`; errors use `{ "success": false, "error": { "code": "...", "message": "..." } }`.

| Method | Endpoint | Body | Result |
| --- | --- | --- | --- |
| POST | `/chat/create` | `userAId`, `userBId` | `chatId` |
| POST | `/chat/:chatId/message/send` | `senderId`, `text`, optional `clientMessageId` | Stored message |
| GET | `/chat/:chatId/messages?limit=50&cursor=...` | — | Chronological page + `nextCursor` |
| POST | `/chat/:chatId/message/:messageId/read` | `userId` | Read receipt |
| POST | `/chat/:chatId/lastseen` | `userId`, `messageId` | Advances last seen |
| GET | `/user/:userId/chats` | — | Relational chat list/member IDs |

### Optional APIs implemented

| Method | Endpoint | Body | Rule |
| --- | --- | --- | --- |
| POST | `/chat/group` | `name`, `memberIds` | Creator becomes group owner; at least three total members |
| POST | `/chat/:chatId/members` | `userId` | Group owner adds a member |
| DELETE | `/chat/:chatId/members/:userId` | — | Group owner removes a non-owner member |
| PATCH | `/chat/:chatId/message/:messageId` | `text` | Only the original sender can edit |
| DELETE | `/chat/:chatId/message/:messageId` | — | Only the original sender can soft-delete |

Delete is intentionally a soft delete: it preserves the message ID, chronological ordering, read receipts, and audit trail while replacing the visible text with `Message deleted`.

```powershell
$headers = @{ Authorization = "Bearer YOUR_JWT" }
$body = @{ userAId = "ALICE_UUID"; userBId = "BOB_UUID" } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://localhost:3000/chat/create -Headers $headers -ContentType application/json -Body $body
```

## Reliability, tests, and interview points

- Invalid UUIDs, empty/overlong text, invalid limits/cursors, and extra fields return `400`; missing data returns `404`; membership/identity violations return `403`.
- Write routes have a 60/minute per-IP rate limit. Multi-instance production should use a shared rate-limit store.
- PostgreSQL connection pool size is 10; app handles graceful shutdown, uses security headers, controlled CORS, timeout, and structured logs.
- There is no distributed transaction between PostgreSQL and Firestore. If Firestore fails, a valid chat can exist with no message; a retry with `clientMessageId` is safe.
- `npm.cmd test` covers deduplication behavior, authorization, ordered/cursor pages, receipts, last-seen, validation, missing chat, spoofing, and Firestore failure propagation. These are unit tests with fakes and require no external credentials.
- No workers or queues are needed for the required synchronous operations. At larger scale add managed secrets, an external identity provider, shared rate limiting, monitoring, and queues only for asynchronous notifications.
