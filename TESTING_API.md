# API Testing Guide (Thunder Client)

This is the beginner-friendly guide for testing every API. Start the server before using Thunder Client:

```powershell
Set-Location -LiteralPath 'C:\Users\Windows 11\codesfortomorrowtask'
npm.cmd run dev
```

Keep that terminal open. Every URL begins with `http://localhost:3000` (never `http\://`).

## Create test users and JWT tokens

In SQL Shell (`psql`), create two test users only if they do not already exist:

```sql
\c chat_backend
INSERT INTO users (name, email)
VALUES ('Alice', 'alice.chat@example.com'), ('Bob', 'bob.chat@example.com')
RETURNING id, name, email;
```

Copy the UUIDs shown by PostgreSQL. In this document they are called `ALICE_ID` and `BOB_ID`.

In a separate PowerShell terminal, create each login token:

```powershell
npm.cmd run token:dev -- ALICE_ID
npm.cmd run token:dev -- BOB_ID
```

Each command prints a long token starting with `eyJ`. Copy it. In every protected Thunder Client request, open the **Auth** tab, select **Bearer Token**, and paste the correct user's token. Tokens expire after one hour.

## Thunder Client environment (recommended)

Create a local Thunder Client environment with these fields. Values in uppercase must be replaced by your real values.

```text
baseUrl      = http://localhost:3000
aliceId      = ALICE_ID
bobId        = BOB_ID
aliceToken   = ALICE_JWT_TOKEN
bobToken     = BOB_JWT_TOKEN
chatId       = copy after Create Chat
messageId    = copy after Send Message
```

URLs below use variables such as `{{baseUrl}}`. You may instead paste the actual values directly.

## 0. Health check

No Auth tab and no body are required.

```text
Method: GET
URL:    {{baseUrl}}/health
```

Expected: `success: true` and `data.status: ok`.

## Mandatory APIs

### 1. Create or get direct chat

Creates a private chat between Alice and Bob. Repeating this request returns the same chat ID; it does not make a duplicate chat.

```text
Method: POST
URL:    {{baseUrl}}/chat/create
Auth:   Alice Bearer Token
```

Body → JSON:

```json
{
  "userAId": "{{aliceId}}",
  "userBId": "{{bobId}}"
}
```

Copy response `data.chatId` into `chatId`.

### 2. Send message

Saves one message to Firestore. `clientMessageId` prevents duplicate writes when the same client request is retried.

```text
Method: POST
URL:    {{baseUrl}}/chat/{{chatId}}/message/send
Auth:   Alice Bearer Token
```

Body → JSON:

```json
{
  "senderId": "{{aliceId}}",
  "text": "Hello Bob from Thunder Client",
  "clientMessageId": "thunder-message-001"
}
```

Copy response `data.id` into `messageId`.

### 3. Get messages

Returns messages in chronological order: oldest first, newest last.

```text
Method: GET
URL:    {{baseUrl}}/chat/{{chatId}}/messages?limit=50
Auth:   Alice or Bob Bearer Token
```

No request body. Response has `data.messages` and `data.nextCursor`. If `nextCursor` is not `null`, test the next page with:

```text
{{baseUrl}}/chat/{{chatId}}/messages?limit=2&cursor=PASTE_NEXT_CURSOR_HERE
```

### 4. Mark message as read

Creates/updates Bob's read receipt for one message in Firestore.

```text
Method: POST
URL:    {{baseUrl}}/chat/{{chatId}}/message/{{messageId}}/read
Auth:   Bob Bearer Token
```

Body → JSON:

```json
{
  "userId": "{{bobId}}"
}
```

Expected: `data.read` is `true`.

### 5. Update last seen message

Stores the newest message Bob has seen. Older requests cannot move last-seen backwards.

```text
Method: POST
URL:    {{baseUrl}}/chat/{{chatId}}/lastseen
Auth:   Bob Bearer Token
```

Body → JSON:

```json
{
  "userId": "{{bobId}}",
  "messageId": "{{messageId}}"
}
```

### 6. List a user's chats

Returns that user's PostgreSQL chats plus member IDs.

```text
Method: GET
URL:    {{baseUrl}}/user/{{bobId}}/chats
Auth:   Bob Bearer Token
```

No body.

## Optional APIs

For group testing, create Charlie and Dave in SQL Shell with the same `INSERT INTO users` pattern above. Generate tokens if you want to authenticate as them. Save their UUIDs as `charlieId` and `daveId`.

### 7. Create group chat

Alice becomes owner automatically. There must be at least three total members, including Alice.

```text
Method: POST
URL:    {{baseUrl}}/chat/group
Auth:   Alice Bearer Token
```

```json
{
  "name": "Thunder Test Group",
  "memberIds": ["{{bobId}}", "{{charlieId}}"]
}
```

Copy response `data.id` into `groupChatId`.

### 8. Add group member

Only the owner can add members.

```text
Method: POST
URL:    {{baseUrl}}/chat/{{groupChatId}}/members
Auth:   Alice/owner Bearer Token
```

```json
{
  "userId": "{{daveId}}"
}
```

### 9. Remove group member

Only the owner can remove a non-owner member. No body is required.

```text
Method: DELETE
URL:    {{baseUrl}}/chat/{{groupChatId}}/members/{{daveId}}
Auth:   Alice/owner Bearer Token
```

### 10. Edit a message

Only its original sender can edit a message.

```text
Method: PATCH
URL:    {{baseUrl}}/chat/{{chatId}}/message/{{messageId}}
Auth:   Alice Bearer Token
```

```json
{
  "text": "This message was edited from Thunder Client"
}
```

### 11. Delete a message

Only its original sender can delete it. No body is required.

```text
Method: DELETE
URL:    {{baseUrl}}/chat/{{chatId}}/message/{{messageId}}
Auth:   Alice Bearer Token
```

This is a soft delete. The message is retained for timeline/read-receipt consistency, but the visible text becomes `Message deleted`.

## Quick error tests

| Change | Expected response |
| --- | --- |
| Send with Bob token but Alice's `senderId` | `403 FORBIDDEN` |
| Send whitespace-only `text` | `400 VALIDATION_ERROR` |
| Use a malformed chat ID | `400 VALIDATION_ERROR` |
| Use a valid UUID that has no chat | `404 CHAT_NOT_FOUND` |
| Edit Alice's message with Bob token | `403 FORBIDDEN` |
| Add member with non-owner token | `403 FORBIDDEN` |

## Common mistakes

- `/chat/{{chatId}}/...` always needs a **chat ID**, never a message ID.
- `/message/{{messageId}}` needs a **message ID**.
- The token must belong to the user shown in the API's Auth line.
- `401 UNAUTHENTICATED` usually means the JWT expired; generate a new token.
