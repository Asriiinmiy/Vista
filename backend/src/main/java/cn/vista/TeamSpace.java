package cn.vista;

import static cn.vista.TravelData.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.*;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.*;
import org.springframework.stereotype.Component;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/me/space")
class TeamSpace {
    final TravelData d;
    final JdbcTemplate db;
    TeamSpace(TravelData d){this.d=d;this.db=d.db;}

    boolean member(String team,String actor) {
        return d.exists("SELECT actor FROM membership WHERE team=? AND actor=?",team,actor);
    }
    String nick(String u){return db.queryForObject("SELECT nickname FROM account WHERE id=?",String.class,u);}
    ObjectNode record(String team,String actor,String kind,ObjectNode value,String photo) {
        String id=id();
        long at=System.currentTimeMillis();
        db.update("INSERT INTO team_record(id,team,actor,kind,payload,created,photo_id) VALUES(?,?,?,?,?,?,?)",
            id,team,actor,kind,value.toString(),at,photo);
        return value.put("id",id).put("kind",kind).put("user",actor).put("at",at).put("version",1);
    }
    void log(String team,String actor,String text) {
        record(team,actor,"log",d.mapper.createObjectNode().put("text",text),null);
    }
    @GetMapping("/{team}")
    @Transactional(readOnly=true)
    public ObjectNode get(@AuthenticationPrincipal Jwt jwt,@PathVariable String team) {
        String u=jwt.getSubject();
        access(member(key(team),u));
        var result=d.mapper.createObjectNode();
        var items=result.putArray("records");
        db.query("""
            SELECT t.id,t.actor,t.kind,t.payload,t.created,t.version,a.nickname FROM team_record t
            JOIN account a ON a.id=t.actor WHERE t.team=? ORDER BY t.created DESC,t.id
            """,(RowCallbackHandler) r->{
            var item=d.parse(r.getString(4));
            item.put("id",r.getString(1)).put("user",r.getString(2)).put("kind",r.getString(3))
                .put("at",r.getLong(5)).put("version",r.getInt(6)).put("name",r.getString(7));
            items.add(item);
        },team);
        var reviews=result.putArray("reviews");
        db.query("SELECT id,actor,recipient,score,comment,appeal,decision,hidden FROM peer_review WHERE team=? AND (actor=? OR recipient=?)",
            (RowCallbackHandler)r->{
                var row=reviews.addObject().put("id",r.getString(1)).put("author",r.getString(2)).put("recipient",r.getString(3))
                    .put("score",r.getInt(4)).put("text",r.getString(5)).put("appealed",r.getString(6)!=null)
                    .put("decision",r.getString(7)).put("hidden",r.getBoolean(8));
            },team,u,u);
        return result;
    }

    void unlink(String team,ObjectNode m){
        String trip=m.path("trip").asText();
        if(trip.isEmpty())return;
        db.queryForList("SELECT id FROM trip WHERE id=? FOR UPDATE",trip);
        db.update("UPDATE recruitment SET trip_id=NULL WHERE id=?",team);
        m.put("trip","");
        for(String user:db.queryForList("SELECT actor FROM membership WHERE team=?",String.class,team))
            if(!d.canRead(user,trip)) {
                db.update("DELETE FROM trip_rules WHERE actor=? AND trip_id=?",user,trip);
                db.update("DELETE FROM reminder_task WHERE actor=? AND trip_id=?",user,trip);
            }
    }

    @PostMapping("/{team}/{action}")
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public void change(@AuthenticationPrincipal Jwt jwt,@PathVariable String team,@PathVariable String action,@RequestBody ObjectNode b) {
        String u=jwt.getSubject();
        var rows=db.queryForList("SELECT content FROM recruitment WHERE id=? FOR UPDATE",String.class,key(team));
        access(!rows.isEmpty() && member(team,u));
        var m=d.parse(rows.get(0));
        String owner=m.path("owner").asText();
        boolean admin=u.equals(owner);
        var members=db.queryForList("SELECT actor FROM membership WHERE team=? ORDER BY actor",String.class,team);
        String link="/groups/"+team,name="「"+m.path("name").asText()+"」";
        var value=d.mapper.createObjectNode();
        switch(action){
            case "notice" -> {
                access(admin);
                db.update("DELETE FROM team_record WHERE team=? AND kind='notice'",team);
                record(team,u,action,value.put("text",required(b,"text",500)),null);
                for(var actor:members) if(!actor.equals(u))d.notifyUser(actor,name+"更新了公告",link);
            }
            case "task" -> {
                String who=key(str(b,"target",36));
                require(members.contains(who));
                record(team,u,action,value.put("text",required(b,"text",120)).put("target",who).put("targetName",nick(who)).put("done",false),null);
                if(!u.equals(who))d.notifyUser(who,name+"有一项清单分配给你",link);
            }
            case "memory" -> {
                String ref=str(b,"photo",100),text=str(b,"text",3000);
                require(!ref.isBlank() || !text.isBlank());
                String photo=null;
                if(!ref.isEmpty()){
                    require(ref.startsWith("media:")); d.photo(u,ref,false);
                    photo=ref.substring(6);
                    require(!d.exists("SELECT media_id FROM published_photo WHERE media_id=?",photo));
                    require(!d.exists("SELECT actor FROM destination_mark WHERE photo_id=?",photo));
                }
                record(team,u,action,value.put("text",text).put("photo",ref),photo);
            }
            case "place" -> {
                String place=str(b,"place",32); d.place(place);
                conflict(!d.exists("SELECT id FROM team_record WHERE team=? AND kind='place' AND payload->>'$.place'=?",team,place));
                record(team,u,action,value.put("place",place),null);
            }
            case "expense","payment" -> {
                long amount=number(b,"amount");
                require(amount>0 && amount<=100000000);
                value.put("amount",amount);
                if("payment".equals(action)){
                    String target=key(str(b,"target",36));
                    require(!target.equals(u) && members.contains(target));
                    value.put("target",target).put("targetName",nick(target)).put("done",false);
                    d.notifyUser(target,name+"有一笔结算待确认",link);
                }else{
                    var participants=array(b,"participants",50);
                    var chosen=new TreeSet<String>();
                    for(var person:participants)require(members.contains(person.asText()) && chosen.add(person.asText()));
                    require(!chosen.isEmpty());
                    var shares=value.putArray("shares");
                    int index=0;
                    for(String who:chosen)shares.addObject().put("user",who).put("name",nick(who))
                        .put("amount",amount/chosen.size()+(index++<amount%chosen.size()?1:0));
                    value.put("text",required(b,"text",80));
                }
                record(team,u,action,value,null);
            }
            case "toggle","remove" -> {
                String id=key(str(b,"id",36));
                var records=db.queryForList("SELECT actor,kind,payload,version FROM team_record WHERE id=? AND team=?",id,team);
                require(!records.isEmpty());
                var row=records.get(0);
                var payload=d.parse(db.queryForObject("SELECT payload FROM team_record WHERE id=?",String.class,id));
                String kind=(String)row.get("kind");
                boolean mine=u.equals(row.get("actor"));
                conflict(number(b,"version")==((Number)row.get("version")).intValue());
                if(action.equals("toggle")){
                    boolean payment=kind.equals("payment");
                    require(payment||kind.equals("task"));
                    access(u.equals(payload.path("target").asText())||(!payment && (mine||admin)));
                    conflict(!payment || !payload.path("done").asBoolean());
                    payload.put("done",!payload.path("done").asBoolean());
                    db.update("UPDATE team_record SET payload=?, version=version+1 WHERE id=?",payload.toString(),id);
                    if(payment)d.notifyUser((String)row.get("actor"),name+"的结算已确认",link);
                }else{
                    access(!kind.equals("log") && (mine || (admin && !Set.of("expense","payment").contains(kind))));
                    conflict(!kind.equals("payment") || !payload.path("done").asBoolean());
                    db.update("DELETE FROM team_record WHERE id=?",id);
                    if(kind.equals("expense"))log(team,u,"撤销了支出「"+payload.path("text").asText()+"」");
                }
            }
            case "invite" -> {
                access(admin);
                String target=key(str(b,"target",36));
                access(d.contact(u,target) && !members.contains(target));
                conflict(!m.path("closed").asBoolean() && !m.path("paused").asBoolean() && members.size()<m.path("limit").asInt()
                    && !today().isAfter(LocalDate.parse(m.path("start").asText())));
                db.update("INSERT INTO team_invitation VALUES(?,?,?)",team,target,System.currentTimeMillis());
                d.notifyUser(target,nick(u)+" 邀请你申请加入"+name,"/mates/"+team);
            }
            case "permission","transfer" -> {
                access(admin);
                String target=key(str(b,"target",36));
                require(!target.equals(u) && members.contains(target));
                if(action.equals("transfer")) {
                    db.update("DELETE FROM team_record WHERE team=? AND kind='transfer'",team);
                    record(team,u,action,value.put("target",target).put("targetName",nick(target)),null);
                    d.notifyUser(target,name+"邀请你接任组长",link);
                }else{
                    boolean allow=b.path("edit").asBoolean();
                    db.update("UPDATE membership SET can_edit=? WHERE team=? AND actor=?",allow,team,target);
                    log(team,u,(allow?"允许":"取消")+nick(target)+"协作添加景点");
                }
            }
            case "accept" -> {
                access(d.exists("SELECT id FROM team_record WHERE id=? AND team=? AND kind='transfer' AND payload->>'$.target'=?",
                    key(str(b,"id",36)),team,u));
                unlink(team,m);
                m.put("owner",u);
                db.update("UPDATE recruitment SET owner_id=?, content=? WHERE id=?",u,m.toString(),team);
                db.update("UPDATE membership SET can_edit=FALSE WHERE team=?",team);
                db.update("DELETE FROM team_record WHERE team=? AND kind='transfer'",team);
                log(team,u,"接任组长，原行程已解除关联");
            }
            case "link" -> {
                access(admin);
                String trip=str(b,"trip",36);
                if(!trip.isEmpty())access(d.exists("SELECT id FROM trip WHERE id=? AND owner_id=?",key(trip),u));
                unlink(team,m);
                m.put("trip",trip);
                db.update("UPDATE recruitment SET trip_id=?,content=? WHERE id=?",trip.isEmpty()?null:trip,m.toString(),team);
                log(team,u,trip.isEmpty()?"解除行程关联":"更新了共享行程");
            }
            case "disband" -> {
                access(admin);
                unlink(team,m);
                m.put("closed",true).put("disbanded",true);
                db.update("UPDATE recruitment SET content=? WHERE id=?",m.toString(),team);
                db.update("DELETE FROM membership WHERE team=?",team);
                db.update("UPDATE application SET state='已退出' WHERE team=? AND state IN ('待审核','已通过')",team);
                for(String actor:members)d.notifyUser(actor,name+"已解散","/mates/"+team);
            }
            case "append" -> append(team,u,m,b,admin);
            case "review" -> {
                String recipient=key(str(b,"target",36));
                long rating=number(b,"score");
                require(!recipient.equals(u) && members.contains(recipient) && rating>=1 && rating<=5);
                conflict(!today().isBefore(LocalDate.parse(m.path("end").asText())));
                db.update("INSERT INTO peer_review(id,team,actor,recipient,score,comment,created) VALUES(?,?,?,?,?,?,?)",
                    id(),team,u,recipient,rating,required(b,"text",400),System.currentTimeMillis());
                d.notifyUser(recipient,name+"收到同行评价",link);
            }
            case "appeal" -> access(db.update("UPDATE peer_review SET appeal=? WHERE team=? AND id=? AND recipient=? AND appeal IS NULL",
                required(b,"text",400),team,key(str(b,"id",36)),u)==1);
            default -> require(false);
        }
        members.forEach(d::ping);
    }

    private void append(String team,String u,ObjectNode m,ObjectNode b,boolean admin) {
        access(admin||d.exists("SELECT actor FROM membership WHERE team=? AND actor=? AND can_edit",team,u));
        String trip=key(m.path("trip").asText()),place=str(b,"place",32);
        d.place(place);
        var raw=d.parse(db.queryForObject("SELECT content FROM trip WHERE id=? FOR UPDATE",String.class,trip));
        conflict(number(b,"version")==raw.path("version").asInt());
        if(b.path("vote").asBoolean()){
            var winners=db.queryForList("SELECT place_id,COUNT(*) AS n FROM ballot WHERE team=? GROUP BY place_id ORDER BY n DESC",team);
            require(!winners.isEmpty() && winners.stream().anyMatch(x->x.get("place_id").equals(place)&&x.get("n").equals(winners.get(0).get("n"))));
        }
        var day=number(b,"day");
        require(day<raw.path("days").size());
        String date=raw.path("days").get((int)day).path("date").asText();
        var list=array(raw,"items",999);
        for(var i:list) conflict(!(i.path("date").asText().equals(date)&&i.path("sharePlace").asBoolean()&&i.path("place").asText().equals(place)));
        String title=db.queryForObject("SELECT name FROM place WHERE id=?",String.class,place);
        list.addObject().put("id",id()).put("name",title).put("date",date).put("kind","景点").put("place",place)
            .put("zone","Asia/Shanghai").put("toZone","Asia/Shanghai").put("price",0).put("currency","CNY")
            .put("costType","预计").put("note","").put("locked",false).put("status","计划中").put("shareTime",false).put("sharePlace",true);
        raw.put("version",raw.path("version").asInt()+1);
        db.update("UPDATE trip SET revision=revision+1,content=? WHERE id=?",raw.toString(),trip);
        log(team,u,"第 "+(day+1)+" 天加入「"+title+"」");
    }
}
