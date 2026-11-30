-- The owner's own private chats, read through a Telegram Business connection.
-- A file of its own, apart from tars.db: database_query can't reach it, only
-- owner_chats_read, which works in the owner's DM alone.

CREATE TABLE connections (
    id          TEXT PRIMARY KEY,
    user_id     INTEGER NOT NULL,  -- the account that connected the bot; only owner accounts count
    enabled     INTEGER NOT NULL,
    updated_at  TEXT NOT NULL
);

CREATE TABLE messages (
    connection_id  TEXT NOT NULL,
    chat_id        INTEGER NOT NULL,  -- the other person
    message_id     INTEGER NOT NULL,
    chat_name      TEXT,
    chat_username  TEXT,
    from_owner     INTEGER NOT NULL,  -- 1 when the owner wrote it
    timestamp      TEXT NOT NULL,
    text           TEXT NOT NULL,
    edited         INTEGER NOT NULL DEFAULT 0,
    deleted        INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (connection_id, chat_id, message_id)
);

CREATE INDEX idx_messages_chat ON messages(chat_id, timestamp);
CREATE INDEX idx_messages_timestamp ON messages(timestamp);
