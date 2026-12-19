package cn.vista;

import static cn.vista.TravelData.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/me/conversations")
class ConversationController {
    private final TravelData d;
    ConversationController(TravelData data){d=data;}

    record Person(String id,String name,String avatar){}
    record Letter(long seq,String id,String user,String text,long at,Long readAt){}
    record Conversation(Person person,List<Letter> messages,boolean canSend,boolean older){}
    record ThreadView(Person person,String text,long at,int unread){}

    @GetMapping
    List<ThreadView> threads(@AuthenticationPrincipal Jwt jwt) {
        String u=jwt.getSubject();
        return d.db.query("""
            WITH ranked AS (
              SELECT IF(sender=?,recipient,sender) peer,content,sent,
              ROW_NUMBER() OVER(PARTITION BY IF(sender=?,recipient,sender) ORDER BY seq DESC) rownum_v,
              SUM(recipient=? AND seen IS NULL) OVER(PARTITION BY IF(sender=?,recipient,sender)) unread
              FROM direct_message WHERE sender=? OR recipient=?)
            SELECT a.id,a.nickname,a.avatar,r.content,r.sent,r.unread FROM ranked r
            JOIN account a ON a.id=r.peer WHERE rownum_v=1 ORDER BY r.sent DESC
            """,(r,i)->new ThreadView(new Person(r.getString(1),r.getString(2),r.getString(3)),
                r.getString(4),r.getLong(5),r.getInt(6)),u,u,u,u,u,u);
    }

    @GetMapping("/{peer}")
    Conversation conversation(@AuthenticationPrincipal Jwt jwt,@PathVariable String peer,@RequestParam(defaultValue="0") long before) {
        String u=jwt.getSubject();
        require(!u.equals(key(peer)));
        var people=d.db.query("SELECT id,nickname,avatar FROM account WHERE id=?",(r,i)->
            new Person(r.getString(1),r.getString(2),r.getString(3)),peer);
        require(!people.isEmpty());
        var messages=d.db.query("""
            SELECT seq,id,sender,content,sent,seen FROM direct_message WHERE
             ((sender=? AND recipient=?) OR (sender=? AND recipient=?)) AND (?=0 OR seq<?)
            ORDER BY seq DESC LIMIT 51
            """,(r,i)->new Letter(r.getLong(1),r.getString(2),r.getString(3),r.getString(4),
            r.getLong(5),r.getObject(6,Long.class)),u,peer,peer,u,before,before);
        boolean older=messages.size()>50;
        if(older)messages.remove(50);
        Collections.reverse(messages);
        return new Conversation(people.get(0),messages,d.contact(u,peer),older);
    }

    @PostMapping("/{peer}")
    @Transactional
    public void send(@AuthenticationPrincipal Jwt jwt,@PathVariable String peer,@RequestBody ObjectNode input) {
        String u=jwt.getSubject();
        access(d.contact(u,key(peer)));
        long now=System.currentTimeMillis();
        if(d.db.queryForObject("SELECT COUNT(*) FROM direct_message WHERE sender=? AND sent>?",Integer.class,u,now-60000)>=40)
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        String id=key(str(input,"id",36));
        d.db.update("INSERT INTO direct_message(id,sender,recipient,content,sent) VALUES(?,?,?,?,?)",
            id,u,peer,required(input,"text",1500).strip(),now);
        d.db.update("INSERT INTO inbox(id,recipient,sent,content,url) VALUES(?,?,?,?,?)",
            id,peer,now,"收到一条新私信","/conversations/"+u);
        d.ping(peer);
        d.ping(u);
    }

    @PutMapping("/{peer}/read")
    @Transactional
    public void read(@AuthenticationPrincipal Jwt jwt,@PathVariable String peer,@RequestBody ObjectNode input) {
        String u=jwt.getSubject();
        long last=number(input,"last");
        int changed=d.db.update("UPDATE direct_message SET seen=? WHERE recipient=? AND sender=? AND seq<=? AND seen IS NULL",
            System.currentTimeMillis(),u,key(peer),last);
        d.db.update("""
            UPDATE inbox n JOIN direct_message m ON n.id=m.id SET n.seen=TRUE
            WHERE n.recipient=? AND m.sender=? AND m.seq<=?
            """,u,peer,last);
        if(changed>0){d.ping(peer);d.ping(u);}
    }
}
