-- Presence only. No location, dwell time or visit log.
CREATE TABLE discovery_seen (
    actor CHAR(36) NOT NULL,
    publication_id CHAR(36) NOT NULL,
    PRIMARY KEY (actor, publication_id),
    FOREIGN KEY (actor) REFERENCES account(id) ON DELETE CASCADE,
    FOREIGN KEY (publication_id) REFERENCES publication(id) ON DELETE CASCADE
);
