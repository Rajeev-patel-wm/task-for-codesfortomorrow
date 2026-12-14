ALTER TABLE chats ALTER COLUMN direct_chat_key DROP NOT NULL;
ALTER TABLE chats DROP CONSTRAINT chats_type_check;
ALTER TABLE chats ADD CONSTRAINT chats_type_check CHECK (type IN ('direct', 'group'));
ALTER TABLE chats ADD COLUMN name VARCHAR(100);

ALTER TABLE chat_members ADD COLUMN role VARCHAR(16) NOT NULL DEFAULT 'member';
ALTER TABLE chat_members ADD CONSTRAINT chat_members_role_check CHECK (role IN ('owner', 'member'));
