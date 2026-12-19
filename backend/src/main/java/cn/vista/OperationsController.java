package cn.vista;

import static cn.vista.TravelData.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;
import java.net.URI;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/me")
class OperationsController {
    final TravelData d;
    final JdbcTemplate db;
    final SessionService sessions;
    OperationsController(TravelData d,SessionService sessions){this.d=d;db=d.db;this.sessions=sessions;}

    private boolean role(String user,boolean lock){
        var roles=db.queryForList("SELECT level_name FROM staff WHERE actor=?"+(lock?" FOR UPDATE":""),String.class,user);
        access(!roles.isEmpty());
        return "admin".equals(roles.get(0));
    }

    @GetMapping("/ops")
    @Transactional(readOnly=true)
    public Map<String,Object> dashboard(@AuthenticationPrincipal Jwt jwt,@RequestParam(defaultValue="") String q) {
        boolean admin=role(jwt.getSubject(),false);
        var out=new HashMap<String,Object>();
        out.put("admin",admin);
        out.put("comments",db.queryForList("SELECT c.id,c.content text,c.media_type medium,COUNT(*) reports FROM post_comment c JOIN comment_flag f ON f.comment_id=c.id WHERE NOT c.removed GROUP BY c.id ORDER BY MIN(f.reported) LIMIT 100"));
        out.put("counts",db.queryForMap("""
            SELECT (SELECT COUNT(*) FROM account a WHERE NOT EXISTS(SELECT 1 FROM account_state s WHERE s.actor=a.id AND s.closed IS NOT NULL)) users,
             (SELECT COUNT(*) FROM publication WHERE NOT withdrawn AND NOT moderated AND kind='post') posts,
             (SELECT COUNT(*) FROM publication WHERE NOT withdrawn AND NOT moderated AND kind='moment' AND observed>?) moments,
             (SELECT COALESCE(SUM(amount),0) FROM ai_usage WHERE usage_day=?) calls
            """,System.currentTimeMillis()-86400000,today()));
        out.put("queue",db.queryForList("""
            SELECT p.id,p.kind,p.content->>'$.title' title,COALESCE(p.content->>'$.body',p.content->>'$.text') detail,
             (SELECT GROUP_CONCAT(r.reason SEPARATOR ' · ') FROM content_report r WHERE r.publication_id=p.id AND r.resolved IS NULL) reports,
             IF(p.moderated,c.appeal,NULL) appeal,p.created FROM publication p LEFT JOIN moderation_case c ON c.publication_id=p.id
             WHERE NOT p.withdrawn AND p.audience<>'personal' AND
              ((p.moderated AND c.appeal IS NOT NULL AND c.decision IS NULL) OR
               (NOT p.moderated AND (p.audience IN ('community','public') OR EXISTS(SELECT 1 FROM content_report x WHERE x.publication_id=p.id AND x.resolved IS NULL))))
             ORDER BY (c.appeal IS NOT NULL AND c.decision IS NULL) DESC,EXISTS(SELECT 1 FROM content_report y WHERE y.publication_id=p.id AND y.resolved IS NULL) DESC,p.created DESC LIMIT 100
            """));
        out.put("appeals",db.queryForList("SELECT id,comment,appeal,score FROM peer_review WHERE appeal IS NOT NULL AND decision IS NULL ORDER BY created LIMIT 100"));
        out.put("notices",db.queryForList("SELECT id,message,place_id place,expires FROM bulletin WHERE NOT revoked AND expires>? ORDER BY created DESC",System.currentTimeMillis()));
        if(admin){
            require(q.length()<=64);
            out.put("people",db.queryForList("""
                SELECT a.id,a.nickname name,a.username,COALESCE(s.level_name,'member') accessLevel,
                 IF(st.suspended,1,0) suspended,COALESCE(l.daily,20) daily,COALESCE(u.amount,0) used
                FROM account a LEFT JOIN staff s ON s.actor=a.id LEFT JOIN account_state st ON st.actor=a.id
                LEFT JOIN ai_limit l ON l.actor=a.id LEFT JOIN ai_usage u ON u.actor=a.id AND u.usage_day=?
                WHERE st.closed IS NULL AND (LOCATE(?,a.username)>0 OR LOCATE(?,a.nickname)>0)
                ORDER BY a.created_at DESC LIMIT 60
                """,today(),q,q));
            out.put("logs",db.queryForList("""
                SELECT a.nickname name,l.operation,l.target,l.reason,l.performed FROM operation_log l JOIN account a ON l.actor=a.id ORDER BY l.id DESC LIMIT 100
                """));
        }
        return out;
    }

    @PostMapping("/ops/{action}")
    @Transactional
    public void operate(@AuthenticationPrincipal Jwt jwt,@PathVariable String action,@RequestBody ObjectNode b){
        String u=jwt.getSubject(),target=str(b,"id",64),reason=required(b,"reason",100);
        boolean admin=role(u,true);
        long now=System.currentTimeMillis();
        switch(action){
            case "member","editor","admin","freeze","restore","limit" -> {
                access(admin && (!u.equals(key(target)) || action.equals("limit")));
                require(d.exists("SELECT id FROM account WHERE id=?",target));
                conflict(!d.exists("SELECT actor FROM account_state WHERE actor=? AND closed IS NOT NULL",target));
                if(action.equals("limit")){
                    long quota=number(b,"daily");require(quota<=1000);
                    db.update("INSERT INTO ai_limit VALUES(?,?) ON DUPLICATE KEY UPDATE daily=VALUES(daily)",target,quota);
                    reason=quota+" 次/日 · "+reason;
                }else if(action.equals("freeze")||action.equals("restore")){
                    boolean freeze=action.equals("freeze");
                    db.update("INSERT INTO account_state(actor,suspended) VALUES(?,?) ON DUPLICATE KEY UPDATE suspended=VALUES(suspended)",target,freeze);
                    if(freeze) {
                        sessions.revoke(target,null);
                        db.update("DELETE FROM calendar_subscription WHERE actor=?",target);
                    }
                }else{
                    db.update("DELETE FROM staff WHERE actor=?",target);
                    if(!action.equals("member"))db.update("INSERT INTO staff VALUES(?,?)",target,action);
                }
            }
            case "hide","keep","reinstate","uphold" -> {
                var p=db.queryForList("SELECT author,moderated FROM publication WHERE id=? AND NOT withdrawn AND audience<>'personal' FOR UPDATE",key(target));
                conflict(!p.isEmpty());
                boolean appeal=action.equals("reinstate")||action.equals("uphold");
                boolean hidden=action.equals("hide")||action.equals("uphold");
                String author=(String)p.get(0).get("author");
                access(!author.equals(u));
                conflict(appeal==d.exists("SELECT id FROM publication WHERE id=? AND moderated",target));
                if(appeal){
                    conflict(db.update("UPDATE moderation_case SET decision=? WHERE publication_id=? AND appeal IS NOT NULL AND decision IS NULL",reason,target)==1);
                }else{
                    var people=db.queryForList("SELECT actor FROM content_report WHERE publication_id=? AND resolved IS NULL",String.class,target);
                    conflict(hidden||!people.isEmpty());
                    db.update("UPDATE content_report SET resolved=?,decision=? WHERE publication_id=? AND resolved IS NULL",now,reason,target);
                    for(String person:people)d.notifyUser(person,"举报处理 · "+(hidden?"已下架":"保留")+" · "+reason,"/inbox");
                    if(hidden)db.update("""
                        INSERT INTO moderation_case(publication_id,explanation) VALUES(?,?)
                        ON DUPLICATE KEY UPDATE explanation=VALUES(explanation),appeal=NULL,decision=NULL
                        """,target,reason);
                }
                db.update("UPDATE publication SET moderated=? WHERE id=?",hidden,target);
                if(appeal||hidden)d.notifyUser(author,(appeal?"申诉结果":"内容审核")+" · "+(hidden?"下架":"恢复")+" · "+reason,"/inbox");
            }
            case "removeReview","retainReview" -> {
                var actors=db.queryForList("SELECT actor,recipient FROM peer_review WHERE id=? AND appeal IS NOT NULL AND decision IS NULL FOR UPDATE",key(target));
                conflict(!actors.isEmpty());
                access(!actors.get(0).containsValue(u));
                boolean remove=action.equals("removeReview");
                db.update("UPDATE peer_review SET decision=?,hidden=? WHERE id=?",reason,remove,target);
                for(Object person:actors.get(0).values())d.notifyUser(person.toString(),"同行评价"+(remove?"已移除":"保留")+" · "+reason,"/inbox");
            }
            case "publish" -> {
                String place=str(b,"place",32),url=str(b,"source",500);
                if(!place.isBlank()){d.place(place);require(!url.isBlank());}
                if(!url.isBlank()){
                    URI source=URI.create(url);
                    require("https".equals(source.getScheme())&&source.getHost()!=null&&source.getUserInfo()==null);
                }
                long days=number(b,"days");require(days>0&&days<=90);
                target=id();
                db.update("INSERT INTO bulletin(id,actor,place_id,message,source_url,created,expires) VALUES(?,?,?,?,?,?,?)",
                    target,u,place.isBlank()?null:place,required(b,"message",240),url,now,now+days*86400000L);
            }
            case "revoke" -> conflict(db.update("UPDATE bulletin SET revoked=TRUE WHERE id=? AND NOT revoked",key(target))==1);
            case "place" -> {
                d.place(target);
                var guide=only(b.path("guide"),"months cost transit stay lat lng sample region alias");
                for(String k:List.of("months","cost","transit","stay"))required(guide,k,120);
                if(!guide.path("sample").asBoolean()){
                    require(guide.path("lat").isNumber()&&guide.path("lng").isNumber()&&Math.abs(guide.path("lat").asDouble())<=90&&Math.abs(guide.path("lng").asDouble())<=180);
                }else guide.remove(List.of("lat","lng"));
                db.update("UPDATE place SET name=?,city=?,theme=?,title=?,guide=? WHERE id=?",required(b,"name",64),required(b,"city",32),required(b,"theme",32),required(b,"title",100),guide.toString(),target);
            }
            default -> require(false);
        }
        db.update("INSERT INTO operation_log(actor,operation,target,reason,performed) VALUES(?,?,?,?,?)",u,action,target,reason,now);
    }

    @GetMapping("/cases")
    List<Map<String,Object>> cases(@AuthenticationPrincipal Jwt jwt){
        return db.queryForList("""
            SELECT p.id,COALESCE(p.content->>'$.title',p.content->>'$.text','现场近况') title,c.explanation,c.appeal,c.decision
            FROM moderation_case c JOIN publication p ON p.id=c.publication_id WHERE p.author=? AND NOT p.withdrawn AND p.moderated
            """,jwt.getSubject());
    }
    @PostMapping("/cases/{id}")
    void appeal(@AuthenticationPrincipal Jwt jwt,@PathVariable String id,@RequestBody ObjectNode input){
        conflict(db.update("""
            UPDATE moderation_case c JOIN publication p ON p.id=c.publication_id SET c.appeal=?
            WHERE p.author=? AND p.id=? AND NOT p.withdrawn AND p.moderated AND c.appeal IS NULL
            """,required(input,"text",300),jwt.getSubject(),key(id))==1);
    }
}
