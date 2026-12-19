package cn.vista;
import static cn.vista.TravelData.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;
import org.springframework.http.*;
import org.springframework.jdbc.core.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1")
class ExploreController {
    static final String VISIBLE="""
        NOT p.withdrawn AND NOT p.moderated AND (p.author=? OR p.audience IN ('community','public')
            OR (p.audience='followers' AND EXISTS(SELECT 1 FROM following f WHERE f.actor=? AND f.target=p.author)))
        """;
    private final TravelData d;
    private final JdbcTemplate db;
    ExploreController(TravelData d){this.d=d;this.db=d.db;}

    @GetMapping("/explore")
    List<ObjectNode> explore(@RequestParam(defaultValue="0") long before) {
        return db.query("""
            SELECT p.content,a.nickname,a.avatar FROM publication p JOIN account a ON a.id=p.author
            WHERE p.audience='public' AND p.kind='post' AND NOT p.withdrawn AND NOT p.moderated
            AND (?=0 OR p.created<?) ORDER BY p.created DESC,p.id LIMIT 48
            """,(r,i)->{
                var p=only(d.parse(r.getString(1)),"id place title body kind theme tags stages excerpts images createdAt");
                p.put("name",r.getString(2)).put("avatar",r.getString(3));
                return p;
            },before,before);
    }

    @GetMapping(value="/explore/media/{id}",produces=MediaType.IMAGE_JPEG_VALUE)
    ResponseEntity<byte[]> photo(@PathVariable String id) {
        var rows=db.queryForList("""
            SELECT m.photo FROM media m JOIN published_photo f ON m.id=f.media_id JOIN publication p ON p.id=f.publication_id
            WHERE m.id=? AND NOT m.private_photo AND p.audience='public' AND p.kind='post'
            AND NOT p.withdrawn AND NOT p.moderated LIMIT 1
            """,byte[].class,key(id));
        if(rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(rows.get(0));
    }

    @PutMapping("/me/posts/{id}/visibility")
    void visibility(@AuthenticationPrincipal Jwt jwt,@PathVariable String id,@RequestBody ObjectNode input) {
        String audience=str(input,"audience",12);
        require(List.of("community","followers","public","personal").contains(audience));
        access(db.update("UPDATE publication SET audience=? WHERE id=? AND kind='post' AND author=? AND NOT withdrawn",
            audience,key(id),jwt.getSubject())==1);
    }

    void visible(String id,String u) {
        access(d.exists("SELECT p.id FROM publication p WHERE p.id=? AND p.kind='post' AND "+VISIBLE,key(id),u,u));
    }
    @PostMapping("/me/posts/{id}/report")
    void report(@AuthenticationPrincipal Jwt jwt,@PathVariable String id,@RequestBody ObjectNode input) {
        String u=jwt.getSubject();
        visible(id,u);
        access(!d.exists("SELECT id FROM publication WHERE id=? AND author=?",id,u));
        db.update("""
            INSERT INTO content_report(id,actor,publication_id,reason,submitted) VALUES(?,?,?,?,?)
            ON DUPLICATE KEY UPDATE reason=IF(resolved IS NULL,VALUES(reason),reason)
            """,id(),u,id,required(input,"reason",300),System.currentTimeMillis());
    }

    @GetMapping("/me/library")
    @Transactional(readOnly=true)
    public ObjectNode library(@AuthenticationPrincipal Jwt jwt) {
        String u=jwt.getSubject();
        var result=d.mapper.createObjectNode();
        var folders=result.putArray("folders");
        var index=new HashMap<String,ArrayNode>();
        db.query("SELECT id,name FROM saved_folder WHERE actor=? ORDER BY name",(RowCallbackHandler)r->{
            index.put(r.getString(1),folders.addObject().put("id",r.getString(1)).put("name",r.getString(2)).putArray("posts"));
        },u);
        db.query("""
            SELECT s.folder,p.id FROM saved_item s JOIN saved_folder a ON a.id=s.folder
            JOIN publication p ON p.id=s.publication_id JOIN reaction r ON r.publication_id=p.id
            WHERE r.actor=? AND r.kind='favorites' AND a.actor=? AND
            """+VISIBLE,(RowCallbackHandler)r->{index.get(r.getString(1)).add(r.getString(2));},u,u,u,u);
        var history=result.putArray("history");
        db.query("SELECT kind,term,occurred FROM library_event WHERE actor=? ORDER BY occurred DESC,id DESC LIMIT 200",
            (RowCallbackHandler)r->{history.addObject().put("kind",r.getString(1)).put("term",r.getString(2)).put("at",r.getLong(3));},u);
        return result;
    }

    @PostMapping("/me/folders")
    Map<String,String> folder(@AuthenticationPrincipal Jwt jwt,@RequestBody ObjectNode input) {
        String folder=id();
        db.update("INSERT INTO saved_folder VALUES(?,?,?)",folder,jwt.getSubject(),required(input,"name",32).strip());
        return Map.of("id",folder);
    }

    @DeleteMapping("/me/folders/{id}")
    void remove(@AuthenticationPrincipal Jwt jwt,@PathVariable String id) {
        access(db.update("DELETE FROM saved_folder WHERE id=? AND actor=?",key(id),jwt.getSubject())==1);
    }

    @PutMapping("/me/folders/{id}/{post}")
    @Transactional
    public void save(@AuthenticationPrincipal Jwt jwt,@PathVariable String id,@PathVariable String post,@RequestParam boolean active) {
        String u=jwt.getSubject();
        access(d.exists("SELECT id FROM saved_folder WHERE id=? AND actor=?",key(id),u));
        visible(post,u);
        if(active) {
            db.update("INSERT INTO reaction VALUES(?,?,'favorites') ON DUPLICATE KEY UPDATE actor=actor",post,u);
            db.update("INSERT INTO saved_item VALUES(?,?) ON DUPLICATE KEY UPDATE folder=folder",id,post);
        } else db.update("DELETE FROM saved_item WHERE folder=? AND publication_id=?",id,post);
    }

    @PostMapping("/me/history")
    void visit(@AuthenticationPrincipal Jwt jwt,@RequestBody ObjectNode input) {
        String u=jwt.getSubject(),kind=str(input,"kind",10),term=required(input,"term",100).strip();
        switch(kind) {
            case "post" -> visible(term,u);
            case "place" -> d.place(term);
            case "search" -> {}
            default -> require(false);
        }
        db.update("INSERT INTO library_event(actor,kind,term,occurred) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE occurred=VALUES(occurred)",
            u,kind,term,System.currentTimeMillis());
    }
    @DeleteMapping("/me/history/{kind}")
    void clear(@AuthenticationPrincipal Jwt jwt,@PathVariable String kind) {
        require(List.of("search","post","place").contains(kind));
        db.update("DELETE FROM library_event WHERE actor=? AND kind=?",jwt.getSubject(),kind);
    }
}
