ALTER TABLE post_comment
 MODIFY publication_id CHAR(36) NULL,
 ADD place_id VARCHAR(32),
 ADD parent_id CHAR(36),
 ADD media_type ENUM('image','video'),
 ADD removed BOOLEAN NOT NULL DEFAULT FALSE,
 ADD FOREIGN KEY(place_id) REFERENCES place(id),
 ADD FOREIGN KEY(parent_id) REFERENCES post_comment(id),
 ADD CHECK ((place_id IS NULL) <> (publication_id IS NULL)),
 ADD INDEX(place_id, created), ADD INDEX(publication_id,created);

CREATE TABLE comment_media (
 comment_id CHAR(36) PRIMARY KEY,
 payload LONGBLOB NOT NULL,
 FOREIGN KEY(comment_id) REFERENCES post_comment(id)
);
CREATE TABLE comment_flag (
 comment_id CHAR(36), actor CHAR(36), reported TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(comment_id,actor), FOREIGN KEY(comment_id) REFERENCES post_comment(id),
 FOREIGN KEY(actor) REFERENCES account(id)
);
