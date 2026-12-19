CREATE TABLE media (
 id CHAR(36) PRIMARY KEY, owner_id CHAR(36) NOT NULL, private_photo BOOLEAN NOT NULL,
 photo MEDIUMBLOB NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(owner_id) REFERENCES account(id)
);
CREATE TABLE publication (
 id CHAR(36) PRIMARY KEY, author CHAR(36) NOT NULL, kind ENUM('post','moment') NOT NULL,
 place_id VARCHAR(32) NOT NULL, observed BIGINT, created BIGINT NOT NULL, withdrawn BOOLEAN NOT NULL DEFAULT FALSE,
 content JSON NOT NULL, INDEX(kind,withdrawn,created), INDEX(place_id,observed),
 FOREIGN KEY(author) REFERENCES account(id), FOREIGN KEY(place_id) REFERENCES place(id)
);
CREATE TABLE published_photo (
 publication_id CHAR(36), media_id CHAR(36), PRIMARY KEY(publication_id,media_id),
 FOREIGN KEY(publication_id) REFERENCES publication(id), FOREIGN KEY(media_id) REFERENCES media(id)
);
CREATE TABLE reaction (
 publication_id CHAR(36), actor CHAR(36), kind ENUM('likes','favorites','reports','helpful','changed'),
 PRIMARY KEY(publication_id,actor,kind),
 FOREIGN KEY(publication_id) REFERENCES publication(id), FOREIGN KEY(actor) REFERENCES account(id)
);
CREATE TABLE post_comment (
 id CHAR(36) PRIMARY KEY, publication_id CHAR(36) NOT NULL, actor CHAR(36) NOT NULL,
 reply_to CHAR(36), content VARCHAR(1000) NOT NULL, created TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(publication_id) REFERENCES publication(id), FOREIGN KEY(actor) REFERENCES account(id),
 FOREIGN KEY(reply_to) REFERENCES account(id)
);
CREATE TABLE following (
 actor CHAR(36), target CHAR(36), PRIMARY KEY(actor,target),
 FOREIGN KEY(actor) REFERENCES account(id), FOREIGN KEY(target) REFERENCES account(id)
);
CREATE TABLE personal_document (
 owner_id CHAR(36), kind ENUM('journal','drafts','settings'), revision INT NOT NULL,
 content JSON NOT NULL, PRIMARY KEY(owner_id,kind), FOREIGN KEY(owner_id) REFERENCES account(id)
);
CREATE TABLE trip (
 id CHAR(36) PRIMARY KEY, owner_id CHAR(36) NOT NULL, revision INT NOT NULL,
 content JSON NOT NULL, created TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(owner_id) REFERENCES account(id)
);
CREATE TABLE recruitment (
 id CHAR(36) PRIMARY KEY, owner_id CHAR(36) NOT NULL, trip_id CHAR(36), capacity INT NOT NULL,
 deadline DATE NOT NULL, content JSON NOT NULL, created TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(owner_id) REFERENCES account(id), FOREIGN KEY(trip_id) REFERENCES trip(id)
);
CREATE TABLE application (
 id CHAR(36) PRIMARY KEY, team CHAR(36) NOT NULL, actor CHAR(36) NOT NULL,
 state ENUM('待审核','已通过','已撤回','已拒绝','已退出') NOT NULL, created TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(team) REFERENCES recruitment(id), FOREIGN KEY(actor) REFERENCES account(id),
 INDEX(team,actor,state)
);
CREATE TABLE membership (
 team CHAR(36), actor CHAR(36), PRIMARY KEY(team,actor),
 FOREIGN KEY(team) REFERENCES recruitment(id), FOREIGN KEY(actor) REFERENCES account(id)
);
CREATE TABLE candidate (
 team CHAR(36), place_id VARCHAR(32), PRIMARY KEY(team,place_id),
 FOREIGN KEY(team) REFERENCES recruitment(id), FOREIGN KEY(place_id) REFERENCES place(id)
);
CREATE TABLE ballot (
 team CHAR(36), actor CHAR(36), place_id VARCHAR(32) NOT NULL, PRIMARY KEY(team,actor),
 FOREIGN KEY(team,actor) REFERENCES membership(team,actor) ON DELETE CASCADE,
 FOREIGN KEY(team,place_id) REFERENCES candidate(team,place_id)
);
CREATE TABLE team_chat (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, team CHAR(36) NOT NULL, actor CHAR(36) NOT NULL,
 content VARCHAR(1000) NOT NULL, sent BIGINT NOT NULL,
 FOREIGN KEY(team) REFERENCES recruitment(id), FOREIGN KEY(actor) REFERENCES account(id)
);
CREATE TABLE trip_rules (
 trip_id CHAR(36), actor CHAR(36), item_id CHAR(36), rules JSON NOT NULL,
 PRIMARY KEY(trip_id,actor,item_id), FOREIGN KEY(trip_id) REFERENCES trip(id), FOREIGN KEY(actor) REFERENCES account(id)
);
CREATE TABLE reminder_task (
 id VARCHAR(190) PRIMARY KEY, trip_id CHAR(36) NOT NULL, actor CHAR(36) NOT NULL,
 due_at BIGINT NOT NULL, ends_at BIGINT NOT NULL, content VARCHAR(500) NOT NULL, url VARCHAR(200) NOT NULL,
 delivered BOOLEAN DEFAULT FALSE, INDEX(delivered,due_at),
 FOREIGN KEY(trip_id) REFERENCES trip(id), FOREIGN KEY(actor) REFERENCES account(id)
);
CREATE TABLE inbox (
 id VARCHAR(190) PRIMARY KEY, recipient CHAR(36) NOT NULL, sent BIGINT NOT NULL, ends_at BIGINT,
 content VARCHAR(500) NOT NULL, url VARCHAR(200) NOT NULL, seen BOOLEAN NOT NULL DEFAULT FALSE,
 FOREIGN KEY(recipient) REFERENCES account(id), INDEX(recipient,sent)
);
