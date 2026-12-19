CREATE TABLE trip_guest (
 trip_id CHAR(36) NOT NULL, actor CHAR(36) NOT NULL,
 permission ENUM('edit','view') NOT NULL, state ENUM('pending','accepted') NOT NULL,
 expires BIGINT NOT NULL, invitation CHAR(36) NOT NULL UNIQUE,
 PRIMARY KEY(trip_id,actor), FOREIGN KEY(trip_id) REFERENCES trip(id) ON DELETE CASCADE,
 FOREIGN KEY(actor) REFERENCES account(id)
);
CREATE TABLE trip_event (
 trip_id CHAR(36) NOT NULL, actor CHAR(36) NOT NULL, revision INT NOT NULL,
 summary VARCHAR(200) NOT NULL, PRIMARY KEY(trip_id,revision),
 FOREIGN KEY(trip_id) REFERENCES trip(id) ON DELETE CASCADE
);
-- Operational proximity radii, not official boundaries. WGS84 only.
CREATE TABLE vicinity (
 place_id VARCHAR(32) NOT NULL, point VARCHAR(32) NOT NULL,
 lat DOUBLE NOT NULL,lng DOUBLE NOT NULL,radius INT NOT NULL,
 PRIMARY KEY(place_id,point), FOREIGN KEY(place_id) REFERENCES place(id)
);
INSERT INTO vicinity
 SELECT id,'',guide->>'$.lat',guide->>'$.lng',
 CASE theme WHEN '城市' THEN 350 WHEN '人文' THEN 250 WHEN '湖泊' THEN 600 WHEN '山野' THEN 900 ELSE 450 END
 FROM place WHERE JSON_EXTRACT(guide,'$.lat') IS NOT NULL AND COALESCE(guide->>'$.sample','false')='false';
INSERT INTO vicinity
 SELECT v.place_id,s.id,v.lat,v.lng,ROUND(v.radius*0.65) FROM vicinity v JOIN spot s ON v.place_id=s.place_id WHERE s.name='景区内' AND v.point='';
UPDATE vicinity SET radius=140 WHERE place_id='hz-bridge' AND point='';
UPDATE vicinity SET radius=95 WHERE place_id='hz-bridge' AND point<>'';
