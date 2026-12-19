CREATE TABLE account (
    id CHAR(36) PRIMARY KEY,
    username VARCHAR(32) NOT NULL UNIQUE,
    password_hash CHAR(60) NOT NULL,
    nickname VARCHAR(16) NOT NULL,
    avatar VARCHAR(32) NOT NULL DEFAULT 'woods',
    bio VARCHAR(80) NOT NULL DEFAULT '',
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
CREATE TABLE content_preference (
    account_id CHAR(36) NOT NULL,
    topic VARCHAR(24) NOT NULL,
    preference ENUM('prefer','hide') NOT NULL,
    PRIMARY KEY (account_id, topic),
    FOREIGN KEY (account_id) REFERENCES account(id) ON DELETE CASCADE
);
CREATE TABLE place (
    id VARCHAR(32) PRIMARY KEY,
    name VARCHAR(64) NOT NULL,
    city VARCHAR(32) NOT NULL,
    theme VARCHAR(32) NOT NULL,
    photo VARCHAR(128) NOT NULL,
    title VARCHAR(100) NOT NULL,
    sort_order INT NOT NULL
);
CREATE TABLE spot (
    id VARCHAR(32) PRIMARY KEY,
    place_id VARCHAR(32) NOT NULL,
    name VARCHAR(64) NOT NULL,
    FOREIGN KEY (place_id) REFERENCES place(id)
);
