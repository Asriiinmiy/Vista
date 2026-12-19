ALTER TABLE publication
 ADD COLUMN audience ENUM('community','public','followers','personal') NOT NULL DEFAULT 'community',
 ADD COLUMN moderated BOOLEAN NOT NULL DEFAULT FALSE,
 ADD INDEX public_feed(audience,withdrawn,moderated,created);
CREATE TABLE content_report (
 id CHAR(36) PRIMARY KEY,
 actor CHAR(36) NOT NULL, publication_id CHAR(36) NOT NULL,
 reason VARCHAR(300) NOT NULL,
 submitted BIGINT NOT NULL, resolved BIGINT, decision VARCHAR(100),
 UNIQUE KEY(actor,publication_id),
 FOREIGN KEY(actor) REFERENCES account(id), FOREIGN KEY(publication_id) REFERENCES publication(id)
);
CREATE TABLE saved_folder (
 id CHAR(36) PRIMARY KEY, actor CHAR(36) NOT NULL,
 name VARCHAR(32) NOT NULL,
 UNIQUE KEY(actor,name), FOREIGN KEY(actor) REFERENCES account(id)
);
CREATE TABLE saved_item (
 folder CHAR(36), publication_id CHAR(36),
 PRIMARY KEY(folder,publication_id),
 FOREIGN KEY(folder) REFERENCES saved_folder(id) ON DELETE CASCADE,
 FOREIGN KEY(publication_id) REFERENCES publication(id)
);
CREATE TABLE library_event (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, actor CHAR(36) NOT NULL,
 kind ENUM('search','post','place') NOT NULL, term VARCHAR(100) NOT NULL, occurred BIGINT NOT NULL,
 UNIQUE KEY(actor,kind,term), INDEX(actor,occurred), FOREIGN KEY(actor) REFERENCES account(id)
);
