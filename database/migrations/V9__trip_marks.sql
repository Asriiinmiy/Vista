CREATE TABLE trip_mark (
 actor CHAR(36), trip_id CHAR(36), item_id VARCHAR(36), marked BIGINT NOT NULL,
 place_id VARCHAR(32), PRIMARY KEY(actor,trip_id,item_id),
 FOREIGN KEY(actor) REFERENCES account(id), FOREIGN KEY(trip_id) REFERENCES trip(id) ON DELETE CASCADE,
 FOREIGN KEY(place_id) REFERENCES place(id)
);
