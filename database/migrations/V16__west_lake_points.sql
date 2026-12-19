-- Group existing WGS84 catalogue reference points into a multi-stop destination.
INSERT INTO place(id,name,city,theme,photo,title,sort_order,guide)
SELECT 'hz-westlake','西湖 · 北线','杭州','湖泊','mirror','从断桥到岳湖',53,
 JSON_SET(guide,'$.alias','西湖白堤北山街 xihu westlake','$.transit','北线各站为区域参考点，请在导航前核对入口')
FROM place WHERE id='hz-moon';
INSERT INTO spot(id,place_id,name)
SELECT CONCAT('west-',id),'hz-westlake',name FROM place WHERE id IN ('hz-bridge','hz-moon','hz-temple');
INSERT INTO vicinity(place_id,point,lat,lng,radius)
SELECT 'hz-westlake',CONCAT('west-',place_id),lat,lng,LEAST(140,radius)
FROM vicinity WHERE point='' AND place_id IN ('hz-bridge','hz-moon','hz-temple');
