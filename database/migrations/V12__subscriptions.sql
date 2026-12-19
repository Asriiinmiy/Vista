ALTER TABLE destination_mark
 ADD COLUMN tracked BOOLEAN NOT NULL DEFAULT FALSE,
 ADD COLUMN notify_from BIGINT,
 ADD COLUMN notify_until BIGINT;
UPDATE destination_mark SET tracked=TRUE WHERE following;
CREATE INDEX reputation ON peer_review(recipient,hidden);
