CREATE TABLE direct_message (
 seq BIGINT AUTO_INCREMENT PRIMARY KEY,
 id CHAR(36) NOT NULL UNIQUE,
 sender CHAR(36) NOT NULL,
 recipient CHAR(36) NOT NULL,
 content VARCHAR(1500) NOT NULL,
 sent BIGINT NOT NULL,
 seen BIGINT,
 INDEX(sender,recipient,seq), INDEX(recipient,sender,seq),
 FOREIGN KEY(sender) REFERENCES account(id),
 FOREIGN KEY(recipient) REFERENCES account(id)
);
ALTER TABLE post_comment ADD COLUMN mentioned CHAR(36), ADD FOREIGN KEY(mentioned) REFERENCES account(id);
