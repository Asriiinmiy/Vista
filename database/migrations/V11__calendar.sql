CREATE TABLE calendar_subscription (
 trip_id CHAR(36) PRIMARY KEY, actor CHAR(36) NOT NULL, digest CHAR(64) NOT NULL UNIQUE,
 expires BIGINT NOT NULL, alarms BOOLEAN NOT NULL,
 FOREIGN KEY(actor) REFERENCES account(id), FOREIGN KEY(trip_id) REFERENCES trip(id) ON DELETE CASCADE
);
