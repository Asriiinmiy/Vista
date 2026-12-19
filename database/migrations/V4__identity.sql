CREATE TABLE login_session (
 id CHAR(36) PRIMARY KEY,
 actor CHAR(36) NOT NULL,
 device VARCHAR(80) NOT NULL,
 started BIGINT NOT NULL,
 expires BIGINT NOT NULL,
 revoked BIGINT,
 INDEX(actor,started),
 FOREIGN KEY(actor) REFERENCES account(id)
);
CREATE TABLE recovery_key (
 actor CHAR(36) PRIMARY KEY,
 digest CHAR(64) NOT NULL,
 issued BIGINT NOT NULL,
 FOREIGN KEY(actor) REFERENCES account(id)
);
CREATE TABLE account_state (
 actor CHAR(36) PRIMARY KEY,
 closed BIGINT,
 suspended BOOLEAN NOT NULL DEFAULT FALSE,
 FOREIGN KEY(actor) REFERENCES account(id)
);
CREATE TABLE failed_login (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 actor CHAR(36) NOT NULL, device VARCHAR(80) NOT NULL, attempted BIGINT NOT NULL,
 INDEX(actor,attempted), FOREIGN KEY(actor) REFERENCES account(id)
);
