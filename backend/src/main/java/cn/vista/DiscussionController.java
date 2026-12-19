package cn.vista;

import static cn.vista.TravelData.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;
import org.springframework.http.*;
import org.springframework.jdbc.core.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/me")
class DiscussionController {
    final TravelData d;
    final JdbcTemplate db;
    final TransactionTemplate tx;
    DiscussionController(TravelData d,TransactionTemplate tx){this.d=d;db=d.db;this.tx=tx;}

    // Apply the same policy to the text, replies, reports and original media.
    static final String ALLOWED="""
        NOT c.removed AND (c.place_id IS NOT NULL OR
          (p.id IS NOT NULL AND (p.observed IS NULL OR p.observed>=?) AND
        """+ExploreController.VISIBLE+"""
        )) AND NOT EXISTS(SELECT 1 FROM account_state s WHERE s.actor IN (c.actor,p.author)
            AND (s.suspended OR s.closed IS NOT NULL))
        AND NOT EXISTS(SELECT 1 FROM personal_document z WHERE z.kind='settings' AND
          ((z.owner_id=? AND (JSON_CONTAINS(z.content,JSON_QUOTE(c.actor),'$.blocked')
                         OR JSON_CONTAINS(z.content,JSON_QUOTE(p.author),'$.blocked')))
           OR (z.owner_id IN(c.actor,p.author) AND JSON_CONTAINS(z.content,JSON_QUOTE(?),'$.blocked'))))
        """;
    static long cutoff(){return System.currentTimeMillis()-86400000;}
    void read(String u,ObjectNode result,Map<String,ObjectNode> index){
        var places=result.putObject("discussions");
        db.query("""
            SELECT c.id,c.publication_id,c.actor,c.reply_to,c.content,a.nickname,c.parent_id,c.place_id,c.media_type,
             UNIX_TIMESTAMP(c.created)*1000,EXISTS(SELECT 1 FROM comment_flag f WHERE f.actor=? AND f.comment_id=c.id)
            FROM post_comment c LEFT JOIN account a ON a.id=c.mentioned LEFT JOIN publication p ON p.id=c.publication_id
            WHERE """+" "+ALLOWED+" ORDER BY c.created,c.id",(RowCallbackHandler) r->{
            var obj=r.getString(8)==null?index.get(r.getString(2)):places;
            if(obj==null)return;
            obj.withArray(r.getString(8)==null?"comments":r.getString(8)).addObject()
                .put("id",r.getString(1)).put("user",r.getString(3)).put("reply",r.getString(4))
                .put("text",r.getString(5)).put("mention",r.getString(6)).put("parent",r.getString(7))
                .put("medium",r.getString(9)).put("at",r.getLong(10)).put("reported",r.getBoolean(11));
        },u,cutoff(),u,u,u,u);
    }
    record Topic(String author,String url,String title){}
    Topic topic(String u,String type,String target){
        if(type.equals("place")){
            d.place(target);
            return new Topic(null,"/places/"+target+"?tab=comments",db.queryForObject("SELECT name FROM place WHERE id=?",String.class,target));
        }
        require(type.equals("post")||type.equals("moment"));
        var rows=db.query("SELECT p.author,p.place_id,p.content FROM publication p WHERE p.id=? AND p.kind=? AND (p.observed IS NULL OR p.observed>=?) AND "+ExploreController.VISIBLE,
            (r,i)->type.equals("post")?new Topic(r.getString(1),"/notes/"+target,d.parse(r.getString(3)).path("title").asText())
            :new Topic(r.getString(1),"/places/"+r.getString(2)+"?highlight="+target,"现场近况"),key(target),type,cutoff(),u,u);
        if(rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var t=rows.get(0);
        access(u.equals(t.author)||d.contact(u,t.author));
        return t;
    }
    @PostMapping("/posts/{target}/comments")
    @Transactional
    public void legacy(@AuthenticationPrincipal Jwt jwt,@PathVariable String target,@RequestBody ObjectNode b){
        create(jwt.getSubject(),"post",target,b,null);
    }
    @PostMapping(value="/discussion/{type}/{target}",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    void send(@AuthenticationPrincipal Jwt jwt,@PathVariable String type,@PathVariable String target,
              @RequestPart ObjectNode body,@RequestPart(required=false) MultipartFile file) {
        String u=jwt.getSubject();
        topic(u,type,target);
        if(file!=null && db.queryForObject("SELECT COUNT(*) FROM post_comment WHERE actor=? AND media_type IS NOT NULL AND created>CURRENT_TIMESTAMP-INTERVAL 5 MINUTE",Integer.class,u)>=20)
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        var media=file==null?null:CommentAttachment.convert(file);
        tx.executeWithoutResult(s->create(u,type,target,body,media));
    }
    void create(String u,String type,String target,ObjectNode b,CommentAttachment media){
        boolean place=type.equals("place");
        String id=key(str(b,"id",36)),text=str(b,"text",1000).strip(),parent=b.path("parent").asText("");
        require(!text.isBlank() || media!=null);
        db.queryForObject("SELECT id FROM account WHERE id=? FOR UPDATE",String.class,u);
        var t=topic(u,type,target);
        if(d.exists("SELECT id FROM post_comment WHERE id=? AND actor=? AND COALESCE(place_id,publication_id)=?",id,u,target))return;
        String reply=b.path("reply").asText(""),mention=b.path("mention").asText("");
        if(!parent.isEmpty() || !reply.isEmpty()){
            var rows=db.queryForList("SELECT actor,id FROM post_comment WHERE "+(place?"place_id":"publication_id")+"=? AND NOT removed AND "+
                (!parent.isEmpty()?"id=?":"actor=?")+" ORDER BY created DESC LIMIT 1 FOR UPDATE",target,key(parent.isEmpty()?reply:parent));
            require(!rows.isEmpty());
            parent=(String)rows.get(0).get("id");reply=(String)rows.get(0).get("actor");
            access(u.equals(reply)||d.contact(u,reply));
        }
        if(!mention.isBlank())access(d.contact(u,key(mention)));
        db.update("INSERT INTO post_comment(id,publication_id,place_id,actor,reply_to,parent_id,content,mentioned,media_type) VALUES(?,?,?,?,?,?,?,?,?)",
            id,place?null:target,place?target:null,u,reply.isEmpty()?null:reply,parent.isEmpty()?null:parent,text,mention.isBlank()?null:mention,media==null?null:media.kind());
        if(media!=null)db.update("INSERT INTO comment_media VALUES(?,?)",id,media.bytes());
        var url=t.url+(t.url.contains("?")?"&":"?")+"comment="+id;
        var recipient=reply.isEmpty()?t.author:reply;
        if(!mention.isBlank()){
            topic(mention,type,target);
            d.notifyUser(mention,"有人在「"+t.title+"」的评论中提到了你",url);
        }
        if(recipient!=null && !mention.equals(recipient) && d.contact(u,recipient) && readable(id,recipient))
            d.notifyUser(recipient,"「"+t.title+"」有新"+(reply.isEmpty()?"评论":"回复"),url);
    }
    boolean readable(String id,String u){
        return d.exists("SELECT c.id FROM post_comment c LEFT JOIN publication p ON p.id=c.publication_id WHERE c.id=? AND "+ALLOWED,
            key(id),cutoff(),u,u,u,u);
    }
    boolean reviewer(String id,String u){
        return d.exists("SELECT actor FROM staff WHERE actor=?",u) && d.exists("SELECT actor FROM comment_flag WHERE comment_id=?",id);
    }
    @GetMapping("/comments/{id}/media")
    @Transactional(readOnly=true)
    public ResponseEntity<byte[]> media(@AuthenticationPrincipal Jwt jwt,@PathVariable String id,@RequestParam(defaultValue="false") boolean review){
        String u=jwt.getSubject();
        access(review?reviewer(key(id),u):readable(id,u));
        var rows=db.query("SELECT m.payload,c.media_type FROM comment_media m JOIN post_comment c ON c.id=m.comment_id WHERE c.id=? AND NOT c.removed",
            (r,i)->ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.valueOf("video".equals(r.getString(2))?"video/mp4":"image/jpeg")).body(r.getBytes(1)),id);
        if(rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return rows.get(0);
    }
    @PostMapping("/comments/{id}/report")
    @Transactional
    public void report(@AuthenticationPrincipal Jwt jwt,@PathVariable String id){
        String u=jwt.getSubject();
        access(readable(id,u));
        db.update("INSERT IGNORE INTO comment_flag(comment_id,actor) SELECT id,? FROM post_comment WHERE id=? AND actor<>? AND NOT removed",u,id,u);
    }
    @DeleteMapping("/comments/{id}")
    @Transactional
    public void remove(@AuthenticationPrincipal Jwt jwt,@PathVariable String id,@RequestParam(defaultValue="false") boolean keep){
        String u=jwt.getSubject();
        if(keep || !d.exists("SELECT id FROM post_comment WHERE id=? AND actor=?",key(id),u)){
            access(reviewer(id,u));
            db.update("INSERT INTO operation_log(actor,operation,target,reason,performed) VALUES(?,?,?,?,?)",u,
                keep?"keepComment":"deleteComment",id,"评论举报复核",System.currentTimeMillis());
        }
        if(!keep){
            db.update("UPDATE post_comment SET removed=TRUE,content='',media_type=NULL WHERE id=?",id);
            db.update("DELETE FROM comment_media WHERE comment_id=?",id);
        }
        db.update("DELETE FROM comment_flag WHERE comment_id=?",id);
    }
}
