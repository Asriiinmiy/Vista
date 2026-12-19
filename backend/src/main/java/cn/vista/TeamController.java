package cn.vista;

import static cn.vista.TravelData.*;
import com.fasterxml.jackson.databind.node.*;
import java.time.LocalDate;
import java.util.*;
import org.springframework.jdbc.core.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/me/teams")
class TeamController {
    final TravelData d;
    final JdbcTemplate db;
    TeamController(TravelData d) { this.d=d; db=d.db; }

    @PostMapping
    @Transactional
    public void create(@AuthenticationPrincipal Jwt jwt,@RequestBody ObjectNode body) {
        String u=jwt.getSubject();
        var m=only(body,"id name interest place start end from limit budget pace body trip question");
        if(m.has("question")) str(m,"question",120);
        String team=key(str(m,"id",36)), trip=str(m,"trip",36);
        if(!trip.isEmpty()) access(d.exists("SELECT id FROM trip WHERE id=? AND owner_id=?",key(trip),u));
        d.place(str(m,"place",32));
        required(m,"name",40); required(m,"body",4000);
        for(String k:List.of("from","interest","pace")) required(m,k,80);
        number(m,"budget");
        long limit=number(m,"limit");
        var start=LocalDate.parse(str(m,"start",10));
        require(limit>=2 && limit<=50 && !start.isBefore(today()) && !LocalDate.parse(str(m,"end",10)).isBefore(start));
        m.put("owner",u);
        db.update("INSERT INTO recruitment(id,owner_id,trip_id,capacity,deadline,content) VALUES(?,?,?,?,?,?)",
            team,u,trip.isEmpty()?null:trip,limit,start,m.toString());
        db.update("INSERT INTO membership(team,actor) VALUES(?,?)",team,u);
    }

    boolean member(String id,String u) {
        return d.exists("SELECT actor FROM membership WHERE team=? AND actor=?",id,u);
    }

    @PostMapping("/{id}/{action}")
    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public void change(@AuthenticationPrincipal Jwt jwt,@PathVariable String id,@PathVariable String action,
                       @RequestBody ObjectNode input) {
        String user=jwt.getSubject();
        var rows=db.queryForList("SELECT content FROM recruitment WHERE id=? FOR UPDATE",String.class,key(id));
        require(!rows.isEmpty());
        var m=d.parse(rows.get(0));
        conflict(!m.path("disbanded").asBoolean());
        String owner=m.path("owner").asText(), name="「"+m.path("name").asText()+"」";
        if(action.equals("apply") || action.equals("approve")) {
            conflict(!m.path("paused").asBoolean() && !m.path("closed").asBoolean());
            conflict(!today().isAfter(LocalDate.parse(m.path("start").asText())) &&
                db.queryForObject("SELECT COUNT(*) FROM membership WHERE team=?",Integer.class,id)<m.path("limit").asInt());
        }
        switch(action) {
            case "pause","resume","close" -> {
                access(owner.equals(user));
                conflict(!m.path("closed").asBoolean());
                boolean closed=action.equals("close");
                m.put("paused",action.equals("pause")).put("closed",closed);
                db.update("UPDATE recruitment SET content=? WHERE id=?",m.toString(),id);
                if(closed) {
                    var pending=db.queryForList("SELECT actor FROM application WHERE team=? AND state='待审核'",String.class,id);
                    db.update("UPDATE application SET state='已拒绝' WHERE team=? AND state='待审核'",id);
                    for(String applicant:pending) d.notifyUser(applicant,name+"已结束招募","/mates/"+id);
                }
            }
            case "apply" -> {
                access(!owner.equals(user));
                conflict(!member(id,user) && !d.exists("SELECT id FROM application WHERE team=? AND actor=? AND state='待审核'",id,user));
                String answer=input.has("answer")?str(input,"answer",400):"";
                require(m.path("question").asText().isBlank()||!answer.isBlank());
                access(d.contact(owner,user));
                db.update("INSERT INTO application(id,team,actor,state,answer) VALUES(?,?,?,'待审核',?)",id(),id,user,answer);
                String nick=db.queryForObject("SELECT nickname FROM account WHERE id=?",String.class,user);
                d.notifyUser(owner,nick+" 申请加入"+name,"/mates/"+id);
            }
            case "approve","reject","withdraw" -> {
                String app=key(str(input,"application",36));
                var apps=db.queryForList("SELECT actor FROM application WHERE team=? AND id=? AND state='待审核'",String.class,id,app);
                conflict(!apps.isEmpty());
                String actor=apps.get(0);
                boolean withdraw=action.equals("withdraw"), ok=action.equals("approve");
                access(user.equals(withdraw?actor:owner));
                String state=withdraw?"已撤回":ok?"已通过":"已拒绝";
                db.update("UPDATE application SET state=? WHERE id=?",state,app);
                if(ok) db.update("INSERT INTO membership(team,actor) VALUES(?,?)",id,actor);
                if(!withdraw) d.notifyUser(actor,name+"申请"+state,(ok?"/groups/":"/mates/")+id);
            }
            case "leave" -> {
                access(!owner.equals(user) && member(id,user));
                db.update("DELETE FROM membership WHERE team=? AND actor=?",id,user);
                db.update("DELETE FROM team_record WHERE team=? AND kind='transfer' AND payload->>'$.target'=?",id,user);
                db.update("UPDATE application SET state='已退出' WHERE team=? AND actor=? AND state='已通过'",id,user);
                String trip=m.path("trip").asText();
                if(!trip.isEmpty()) {
                    db.queryForList("SELECT id FROM trip WHERE id=? FOR UPDATE",trip);
                    if(!d.canRead(user,trip)) {
                        db.update("DELETE FROM trip_rules WHERE trip_id=? AND actor=?",trip,user);
                        db.update("DELETE FROM reminder_task WHERE trip_id=? AND actor=?",trip,user);
                    }
                }
            }
            case "chat","option","vote" -> {
                access(member(id,user));
                if(action.equals("chat")) {
                    db.update("INSERT INTO team_chat(team,actor,content,sent) VALUES(?,?,?,?)",
                        id,user,required(input,"text",1000),System.currentTimeMillis());
                } else {
                    String place=str(input,"place",32);
                    d.place(place);
                    if(action.equals("option")) db.update("INSERT INTO candidate VALUES(?,?)",id,place);
                    else {
                        require(d.exists("SELECT team FROM candidate WHERE team=? AND place_id=?",id,place));
                        db.update("INSERT INTO ballot VALUES(?,?,?) ON DUPLICATE KEY UPDATE place_id=?",id,user,place,place);
                    }
                }
            }
            default -> require(false);
        }
        for(String member:db.queryForList("SELECT actor FROM membership WHERE team=?",String.class,id)){
            if(member.equals(user))continue;
            if(action.equals("chat"))d.notifyUser(member,name+"有新消息","/groups/"+id);
            else d.ping(member);
        }
    }

    ArrayNode teams(String u) {
        var list=d.mapper.createArrayNode();
        var groups=new HashMap<String,ObjectNode>();
        db.query("SELECT id,content FROM recruitment ORDER BY created DESC",(RowCallbackHandler) r -> {
            var m=d.parse(r.getString(2));
            list.add(m); groups.put(r.getString(1),m);
            m.putArray("apps");
            var g=m.putObject("group");
            for(var k:List.of("members","options","chat")) g.putArray(k);
            g.putObject("votes");
        });
        var visible=new HashSet<String>();
        db.query("SELECT team,actor,can_edit FROM membership",(RowCallbackHandler) r -> {
            String team=r.getString(1), actor=r.getString(2);
            var m=groups.get(team);
            if(actor.equals(u)) visible.add(team);
            m.withObject("/group").withArray("members").addObject().put("user",actor).put("edit",r.getBoolean(3)||actor.equals(m.path("owner").asText()));
        });
        groups.forEach((id,m)->{
            if(!visible.contains(id)) {
                var members=m.withObject("/group").withArray("members");
                m.put("memberCount",members.size());
                members.removeAll();
                if(!m.path("trip").asText().isEmpty()) m.put("trip","linked");
            }
        });
        db.query("""
            SELECT a.team,a.id,a.actor,a.state,a.answer FROM application a JOIN recruitment r ON a.team=r.id
            WHERE r.owner_id=? OR a.actor=? ORDER BY a.created DESC,a.id
            """,(RowCallbackHandler) r -> {
            groups.get(r.getString(1)).withArray("apps").addObject().put("id",r.getString(2)).put("user",r.getString(3)).put("state",r.getString(4)).put("answer",r.getString(5));
        },u,u);
        db.query("SELECT c.team,c.place_id FROM candidate c JOIN membership m ON m.team=c.team WHERE m.actor=?",
            (RowCallbackHandler) r -> { groups.get(r.getString(1)).withObject("/group").withArray("options").add(r.getString(2)); },u);
        db.query("SELECT b.team,b.actor,b.place_id FROM ballot b JOIN membership m ON m.team=b.team WHERE m.actor=?",
            (RowCallbackHandler) r -> { groups.get(r.getString(1)).withObject("/group").withObject("/votes").put(r.getString(2),r.getString(3)); },u);
        db.query("SELECT c.team,c.actor,c.content,c.sent FROM team_chat c JOIN membership m ON m.team=c.team WHERE m.actor=? ORDER BY c.id",
            (RowCallbackHandler) r -> { groups.get(r.getString(1)).withObject("/group").withArray("chat").addObject()
                .put("user",r.getString(2)).put("text",r.getString(3)).put("at",r.getLong(4)); },u);
        db.query("SELECT team FROM team_invitation WHERE actor=?",(RowCallbackHandler)r->{groups.get(r.getString(1)).put("invited",true);},u);
        for(int i=list.size()-1;i>=0;i--) {
            var m=list.get(i);
            if(m.path("disbanded").asBoolean() || (m.path("closed").asBoolean() || m.path("paused").asBoolean()) &&
                !visible.contains(m.path("id").asText()) && m.path("apps").isEmpty()) list.remove(i);
        }
        return list;
    }
}
