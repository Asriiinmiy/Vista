CREATE TABLE staff (
 actor CHAR(36) PRIMARY KEY, level_name ENUM('admin','editor') NOT NULL,
 FOREIGN KEY(actor) REFERENCES account(id)
);
CREATE TABLE operation_log (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, actor CHAR(36) NOT NULL, operation VARCHAR(32) NOT NULL,
 target VARCHAR(64) NOT NULL, reason VARCHAR(160) NOT NULL, performed BIGINT NOT NULL,
 FOREIGN KEY(actor) REFERENCES account(id)
);
CREATE TABLE bulletin (
 id CHAR(36) PRIMARY KEY, actor CHAR(36) NOT NULL, place_id VARCHAR(32), message VARCHAR(240) NOT NULL,
 source_url VARCHAR(500) NOT NULL, created BIGINT NOT NULL, expires BIGINT NOT NULL, revoked BOOLEAN NOT NULL DEFAULT FALSE,
 FOREIGN KEY(place_id) REFERENCES place(id), FOREIGN KEY(actor) REFERENCES account(id)
);
CREATE TABLE ai_limit (
 actor CHAR(36) PRIMARY KEY, daily INT NOT NULL,
 FOREIGN KEY(actor) REFERENCES account(id)
);
CREATE TABLE ai_usage (
 actor CHAR(36), usage_day DATE, amount INT NOT NULL,
 PRIMARY KEY(actor,usage_day), FOREIGN KEY(actor) REFERENCES account(id)
);
CREATE TABLE moderation_case (
 publication_id CHAR(36) PRIMARY KEY, explanation VARCHAR(100) NOT NULL, appeal VARCHAR(300), decision VARCHAR(100),
 FOREIGN KEY(publication_id) REFERENCES publication(id)
);
INSERT INTO content_report(id,actor,publication_id,reason,submitted)
SELECT UUID(),r.actor,p.id,'现场信息待核实',p.created FROM reaction r
JOIN publication p ON p.id=r.publication_id WHERE r.kind='reports' AND NOT p.withdrawn;
ALTER TABLE place ADD COLUMN guide JSON;
UPDATE place SET guide=JSON_OBJECT('months','10–5 月','cost','约 350–650 元 / 日','transit','德钦县城转车至飞来寺','stay','飞来寺周边，清晨观景更方便','lat',28.44,'lng',98.88) WHERE id='snow';
UPDATE place SET guide=JSON_OBJECT('months','3–5 月、10–11 月','cost','约 200–450 元 / 日','transit','市区乘公交到大鹏中心后转车','stay','较场尾民宿或大鹏街道酒店','lat',22.59,'lng',114.49) WHERE id='sea';
UPDATE place SET guide=JSON_OBJECT('months','3–5 月、9–11 月','cost','约 200–400 元 / 日','transit','丽江站转公交到古城口，古城内步行','stay','北门附近便于接驳','lat',26.872,'lng',100.236) WHERE id='town';
UPDATE place SET guide=JSON_OBJECT('months','12–3 月','cost','约 250–500 元 / 日','transit','元阳转乘当地车辆，提前确认回程','stay','多依树村一带适合清晨出发','lat',23.09,'lng',102.79) WHERE id='hill';
UPDATE place SET guide=JSON_OBJECT('months','5–10 月','cost','约 250–450 元 / 日','transit','香格里拉市区乘车至游客中心','stay','独克宗古城周边','lat',27.861,'lng',99.705) WHERE id='city';
UPDATE place SET guide=JSON_OBJECT('months','四季','cost','约 150–300 元 / 日','transit','市内公交转步行','stay','附近街区民宿','sample',true) WHERE guide IS NULL;
CREATE TABLE destination_mark (
 actor CHAR(36), place_id VARCHAR(32), wanted BOOLEAN DEFAULT FALSE, visited BIGINT, following BOOLEAN DEFAULT FALSE,
 rating INT, feedback VARCHAR(400), photo_id CHAR(36), changed BIGINT,
 PRIMARY KEY(actor,place_id), FOREIGN KEY(actor) REFERENCES account(id),
 FOREIGN KEY(place_id) REFERENCES place(id), FOREIGN KEY(photo_id) REFERENCES media(id)
);
CREATE INDEX rapid_publications ON publication(author,kind,created);
