package cn.vista;
import static cn.vista.TravelData.*;
import java.util.*;
import com.fasterxml.jackson.databind.node.*;
import org.springframework.jdbc.core.*;
import org.springframework.transaction.annotation.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;

@RestController
@RequestMapping("/api/v1/me")
class Companions{
    final TravelData d; final JdbcTemplate db;
    Companions(TravelData d){this.d=d;db=d.db;}
    @GetMapping("/companions")
    ArrayNode find(@AuthenticationPrincipal Jwt jwt,@RequestParam String q){
        require(q.length()<=32&&!q.isBlank());
        var list=d.mapper.createArrayNode();
        String me=jwt.getSubject();
        for(var r:db.queryForList("SELECT id,nickname,avatar FROM account WHERE username=? OR LOCATE(?,nickname)>0 ORDER BY username=? DESC LIMIT 15",q,q,q))
            if(d.contact(me,r.get("id").toString()))list.addObject().put("id",r.get("id").toString()).put("name",r.get("nickname").toString()).put("avatar",r.get("avatar").toString());
        return list;
    }
    @GetMapping("/invitations")
    ArrayNode pending(@AuthenticationPrincipal Jwt jwt){
        var list=d.mapper.createArrayNode();
        String u=jwt.getSubject();
        for(var r:db.queryForList("SELECT t.owner_id,g.trip_id,g.invitation,g.permission,t.content->>'$.name' title,a.nickname FROM trip_guest g JOIN trip t ON g.trip_id=t.id JOIN account a ON t.owner_id=a.id WHERE g.actor=? AND g.state='pending' AND g.expires>?",u,System.currentTimeMillis()))
            if(d.contact(u,r.get("owner_id").toString())) list.addPOJO(r);
        return list;
    }
    @PostMapping("/trips/{trip}/members")
    @Transactional(isolation=Isolation.READ_COMMITTED)
    void act(@AuthenticationPrincipal Jwt jwt,@PathVariable String trip,@RequestBody ObjectNode body){
        String u=jwt.getSubject(),op=required(body,"action",12);
        var rows=db.queryForList("SELECT owner_id FROM trip WHERE id=? FOR UPDATE",String.class,key(trip));
        access(!rows.isEmpty());
        String owner=rows.get(0),actor=owner.equals(u)?key(str(body,"actor",36)):u;
        long now=System.currentTimeMillis();
        db.update("DELETE FROM trip_guest WHERE trip_id=? AND state='pending' AND expires<=?",trip,now);
        if(op.equals("invite")||op.equals("role")){
            access(owner.equals(u)&&d.contact(owner,actor));
            String role=str(body,"role",4);
            require(Set.of("edit","view").contains(role));
            if(op.equals("invite")){
                db.update("INSERT INTO trip_guest VALUES(?,?,?,'pending',?,?)",trip,actor,role,now+7*86400000L,id());
                d.notifyUser(actor,"收到一份私人行程邀请，7 天内有效","/inbox");
            }else{
                conflict(db.update("UPDATE trip_guest SET permission=? WHERE trip_id=? AND actor=? AND state='accepted'",role,trip,actor)==1);
                d.notifyUser(actor,"行程权限已变更","/trips/"+trip);
            }
        }else if(op.equals("accept")||op.equals("decline")){
            access(!owner.equals(u)&&d.contact(owner,u));
            String query=op.equals("accept")?"UPDATE trip_guest SET state='accepted'":"DELETE FROM trip_guest";
            conflict(db.update(query+" WHERE trip_id=? AND actor=? AND state='pending' AND invitation=?",trip,u,key(str(body,"invitation",36)))==1);
            d.notifyUser(owner,op.equals("accept")?"朋友接受了行程邀请":"朋友婉拒了行程邀请","/trips/"+trip);
        }else{
            require(op.equals("remove"));
            conflict(db.update("DELETE FROM trip_guest WHERE trip_id=? AND actor=?",trip,actor)==1);
            d.notifyUser(owner.equals(u)?actor:owner,owner.equals(u)?"行程邀请或共享已撤销":"同行成员已退出","/inbox");
        }
        d.ping(owner);d.ping(actor);
    }
}
