ALTER TABLE application ADD COLUMN answer VARCHAR(400) NOT NULL DEFAULT '';
ALTER TABLE membership ADD COLUMN can_edit BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE team_invitation(
 team CHAR(36), actor CHAR(36), invited BIGINT NOT NULL,
 PRIMARY KEY(team,actor), FOREIGN KEY(team) REFERENCES recruitment(id),FOREIGN KEY(actor) REFERENCES account(id)
);
CREATE TABLE team_record(
 id CHAR(36) PRIMARY KEY, team CHAR(36) NOT NULL, actor CHAR(36) NOT NULL,
 kind ENUM('notice','task','memory','place','expense','payment','log','transfer') NOT NULL,
 payload JSON NOT NULL, created BIGINT NOT NULL, version INT NOT NULL DEFAULT 1,
 photo_id CHAR(36), INDEX(team,created), INDEX(photo_id),
 FOREIGN KEY(team) REFERENCES recruitment(id),FOREIGN KEY(actor) REFERENCES account(id),
 FOREIGN KEY(photo_id) REFERENCES media(id)
);
CREATE TABLE peer_review(
 id CHAR(36) PRIMARY KEY, team CHAR(36) NOT NULL, actor CHAR(36) NOT NULL, recipient CHAR(36) NOT NULL,
 score INT NOT NULL, comment VARCHAR(400) NOT NULL, created BIGINT NOT NULL, appeal VARCHAR(400), decision VARCHAR(200), hidden BOOLEAN DEFAULT FALSE,
 UNIQUE KEY(team,actor,recipient), FOREIGN KEY(team) REFERENCES recruitment(id),
 FOREIGN KEY(actor) REFERENCES account(id), FOREIGN KEY(recipient) REFERENCES account(id)
);
