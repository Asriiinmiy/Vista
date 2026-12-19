CREATE TABLE assistant_turn (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, actor CHAR(36) NOT NULL, thread CHAR(36) NOT NULL,
 seq INT NOT NULL, prompt VARCHAR(1000) NOT NULL, reply TEXT NOT NULL, mode VARCHAR(16) NOT NULL,
 reference_data JSON NOT NULL, created BIGINT NOT NULL, used_model BOOLEAN NOT NULL,
 FOREIGN KEY(actor) REFERENCES account(id), UNIQUE KEY(actor,thread,seq), INDEX(actor,created)
);
