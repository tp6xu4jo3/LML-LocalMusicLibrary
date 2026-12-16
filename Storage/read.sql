SELECT json_set(v,
 '$.artistCovers',(SELECT json_group_object(name,cover) FROM artists WHERE cover IS NOT NULL),
 '$.tracks',(SELECT json_group_array(json_set(payload,'$.id',id,'$.title',title,'$.artist',artist)) FROM (SELECT * FROM tracks ORDER BY pos)),
 '$.albums',(SELECT json_group_array(json_set(payload,'$.id',id,'$.title',title,'$.artist',artist,'$.entries',
 (SELECT json_group_array(json_object('trackId',track,'number',number)) FROM (SELECT track,number FROM entries WHERE album=a.id ORDER BY pos))))
 FROM (SELECT * FROM albums ORDER BY pos) a),
 '$.playlists',(SELECT json_group_array(json_set(payload,'$.id',id,'$.title',title,'$.trackIds',
 (SELECT json_group_array(track) FROM (SELECT track FROM members WHERE list=p.id ORDER BY pos))))
 FROM (SELECT * FROM playlists ORDER BY pos) p),
 '$.singles',(SELECT json_group_array(track) FROM (SELECT track FROM singles ORDER BY pos))
) FROM meta WHERE k='header';
