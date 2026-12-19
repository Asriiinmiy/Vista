package cn.vista;

import static cn.vista.TravelData.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.*;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import org.springframework.jdbc.core.*;
import org.springframework.scheduling.annotation.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@EnableScheduling
class ReminderService {
    final TravelData d;
    final JdbcTemplate db;
    ReminderService(TravelData d) { this.d=d; db=d.db; }

    Map<String,ArrayNode> read(String trip,String actor) {
        var rules=new HashMap<String,ArrayNode>();
        db.query("SELECT item_id,rules FROM trip_rules WHERE trip_id=? AND actor=?",(RowCallbackHandler) r->{
            rules.put(r.getString(1),array(d.parse(r.getString(2)),"rules",7));
        },trip,actor);
        return rules;
    }
    void rebuildMembers(ObjectNode trip) {
        String id=trip.path("id").asText();
        var members=db.queryForList("SELECT DISTINCT actor FROM trip_rules WHERE trip_id=? AND actor<>?",String.class,id,trip.path("owner").asText());
        for(String u:members) {
            var visible=TripController.shared(trip);
            var rules=read(id,u);
            for(var i:visible.path("items")) {
                if(!i.hasNonNull("start")) rules.remove(i.path("id").asText());
                else {
                    var list=rules.get(i.path("id").asText());
                    if(list!=null) for(int j=list.size()-1;j>=0;j--) {
                        try { target(i,list.get(j)); }
                        catch(org.springframework.web.server.ResponseStatusException e) { list.remove(j); }
                    }
                }
            }
            replace(visible,u,rules);
        }
    }

    static String clock(long t,ZoneId zone,String pattern) {
        return DateTimeFormatter.ofPattern(pattern).withZone(zone).format(Instant.ofEpochMilli(t));
    }
    static long target(JsonNode i,JsonNode r) {
        long start=number(i,"start");
        String kind=i.path("kind").asText();
        var valid=TripController.rides.contains(kind)?Set.of("出门","出发"):
            "住宿".equals(kind)?Set.of("入住","退房"):"门票预约".equals(kind)?Set.of("入场","集合"):Set.of("开始");
        require(valid.contains(str(r,"event",8)));
        long t=switch(str(r,"event",8)) {
            case "出门" -> r.hasNonNull("manual")?number(r,"manual"):start-(minutes(r,"road")+minutes(r,"buffer"))*60000;
            case "退房" -> number(i,"end");
            case "集合" -> number(i,"meetAt");
            case "出发","入住","入场","开始" -> start;
            default -> { require(false); yield 0; }
        };
        require((!r.hasNonNull("manual") || number(r,"manual")<=start) &&
            (!r.hasNonNull("custom") || number(r,"custom")<=t));
        return t;
    }
    static long minutes(JsonNode r,String key) {
        long v=number(r,key); require(v<=525600); return v;
    }
    void replace(ObjectNode trip,String actor,Map<String,ArrayNode> rules) {
        String id=trip.path("id").asText();
        long now=System.currentTimeMillis();
        db.update("DELETE FROM trip_rules WHERE trip_id=? AND actor=?",id,actor);
        db.update("DELETE FROM reminder_task WHERE trip_id=? AND actor=? AND delivered=FALSE AND due_at>?",id,actor,now);
        for(var item:trip.path("items")) {
            String itemId=item.path("id").asText();
            var list=rules.get(itemId);
            if(list==null || list.isEmpty()) continue;
            var events=new HashSet<String>();
            for(var rule:list) {
                String event=str(rule,"event",8);
                require(events.add(event) && actor.equals(rule.path("user").asText()));
                minutes(rule,"minutes");
                long t=target(item,rule);
                long at=rule.hasNonNull("custom")?number(rule,"custom"):t-minutes(rule,"minutes")*60000;
                if(item.path("status").asText().equals("已取消")) continue;
                var times=new HashSet<Long>();
                times.add(at);
                boolean go="出门".equals(event);
                if(go && rule.path("again").asBoolean()) times.add(t);
                var zone=TripController.zone(item,"退房".equals(event)?"toZone":"zone");
                long start=number(item,"start");
                String text=go?clock(t,zone,"HH:mm")+" 该出门了，"+clock(start,zone,"HH:mm")+" 从"+
                    item.path("from").asText(item.path("name").asText())+"发车"+
                    (rule.hasNonNull("manual")?"（手动）":" · 路程 "+rule.path("road").asInt()+" 分钟 + 预留 "+rule.path("buffer").asInt()+" 分钟"):
                    item.path("name").asText()+" · "+clock(t,zone,"M/d HH:mm")+" "+event;
                for(long due:times) if(due>now) {
                    String task=String.join("/",actor,id,itemId,event,Long.toString(due),Long.toString(number(rule,"version")));
                    db.update("INSERT INTO reminder_task(id,trip_id,actor,due_at,ends_at,content,url) VALUES(?,?,?,?,?,?,?)",
                        task,id,actor,due,item.path("end").asLong(start),text,"/trips/"+id+"?item="+itemId);
                }
            }
            var doc=d.mapper.createObjectNode(); doc.set("rules",list);
            db.update("INSERT INTO trip_rules VALUES(?,?,?,?)",id,actor,itemId,doc.toString());
        }
    }

    @Scheduled(fixedDelay=3000)
    @Transactional
    public void dispatch() {
        var ids=db.queryForList("SELECT id FROM reminder_task WHERE NOT delivered AND due_at<=? ORDER BY due_at LIMIT 100 FOR UPDATE SKIP LOCKED",
            String.class,System.currentTimeMillis());
        for(var id:ids) {
            db.update("""
                INSERT INTO inbox(id,recipient,sent,ends_at,content,url)
                SELECT id,actor,due_at,ends_at,content,url FROM reminder_task WHERE id=?
                ON DUPLICATE KEY UPDATE recipient=recipient
                """,id);
            db.update("UPDATE reminder_task SET delivered=TRUE WHERE id=?",id);
            d.ping(id.substring(0,id.indexOf('/')));
        }
    }
}
