package cn.vista;

import static cn.vista.TravelData.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.*;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/me/trips")
class TripController {
    final TravelData d;
    final JdbcTemplate db;
    final ReminderService reminders;
    TripController(TravelData d, ReminderService reminders) { this.d=d; db=d.db; this.reminders=reminders; }
    static final Set<String> rides=Set.of("火车","飞机","大巴","轮船","自驾","接送");
    static final Set<String> kinds=Set.of("景点","餐饮","活动","住宿","门票预约","自定义");
    static ZoneId zone(JsonNode i,String key) {
        String zone=str(i,key,64);
        require(ZoneId.getAvailableZoneIds().contains(zone));
        return ZoneId.of(zone);
    }
    static LocalDate local(long ms,ZoneId zone) { return Instant.ofEpochMilli(ms).atZone(zone).toLocalDate(); }

    void validate(JsonNode i,Set<LocalDate> days) {
        String kind=str(i,"kind",12);
        require(kinds.contains(kind) || rides.contains(kind));
        var day=LocalDate.parse(str(i,"date",10));
        require(days.contains(day));
        required(i,"name",120);
        number(i,"price");
        require(Set.of("CNY","USD","EUR","JPY","KRW").contains(str(i,"currency",3)));
        require(Set.of("预计","实际").contains(str(i,"costType",4)));
        require(Set.of("计划中","已订","已取消").contains(str(i,"status",8)));
        for(String k:List.of("shareTime","sharePlace","locked")) require(i.path(k).isBoolean());
        if(i.hasNonNull("place") && !i.path("place").asText().isEmpty()) d.place(str(i,"place",32));
        var z=zone(i,"zone"); var to=zone(i,"toZone");
        if(i.hasNonNull("start")) require(local(number(i,"start"),z).equals(day));
        if(i.hasNonNull("end")) {
            require(number(i,"end")>number(i,"start"));
            if(kind.equals("住宿")) {
                var out=local(number(i,"end"),to);
                require(out.isAfter(day) && days.contains(out) && !out.isAfter(day.plusDays(60)));
            }
        }
        if(i.hasNonNull("meetAt")) require(number(i,"meetAt")<=number(i,"start"));
        for(var field:List.of("from","to","code","gate","seat","terminal","address","meeting","boarding"))
            if(i.hasNonNull(field)) str(i,field,150);
        if(i.hasNonNull("stayMinutes"))require(number(i,"stayMinutes")<=1440);
        if(i.hasNonNull("transfer")){
            var leg=i.path("transfer");
            require(Set.of("步行","骑行","驾车","打车","地铁","公交","其他").contains(str(leg,"mode",4)));
            key(str(leg,"from",36));
            if(leg.hasNonNull("minutes")) require(number(leg,"minutes")<=4320);
            if(leg.hasNonNull("buffer")) require(number(leg,"buffer")<=360);
            if(leg.hasNonNull("alternative")) require(number(leg,"alternative")<=2);
            str(leg,"start",32);str(leg,"finish",32);
            ((ObjectNode)leg).retain("from","start","finish","mode","minutes","buffer","alternative");
        }
        str(i,"note",5000);
    }

    private ObjectNode merge(ObjectNode original,ObjectNode input){
        var result=original.deepCopy();
        var items=result.putArray("items");
        var old=new LinkedHashMap<String,JsonNode>();
        for(var i:original.path("items"))old.put(i.path("id").asText(),i);
        for(var row:array(input,"items",1000)){
            var key=key(str(row,"id",36));
            var prior=old.remove(key);
            if(prior!=null&&(!prior.path("shareTime").asBoolean()&&!prior.path("sharePlace").asBoolean()))access(false);
            if(prior!=null&&!editable(prior)){items.add(prior);continue;}
            access("景点".equals(row.path("kind").asText()) && row.path("sharePlace").asBoolean() && row.path("shareTime").asBoolean());
            var out=prior==null?d.mapper.createObjectNode().put("kind","景点").put("id",key)
                .put("price",0).put("currency","CNY").put("costType","预计").put("status","计划中").put("locked",false)
                .put("note","").put("sharePlace",true).put("shareTime",true):(ObjectNode)prior.deepCopy();
            out.remove(List.of("start","end","transfer","stayMinutes"));
            out.setAll(only(row,"place date start end zone toZone transfer stayMinutes"));
            String p=required(row,"place",32);
            d.place(p);
            out.put("name",db.queryForObject("SELECT name FROM place WHERE id=?",String.class,p));
            items.add(out);
        }
        for(var i:old.values())if(!editable(i))items.add(i);
        // The owner retains the sequence of private stops when a collaborator reorders shared ones.
        var ordered=new ArrayList<JsonNode>();
        var visible=new ArrayDeque<JsonNode>();
        for(var i:items)if(editable(i))visible.add(i);
        for(var i:original.path("items")){
            if(!editable(i))ordered.add(i);
            else if(!visible.isEmpty())ordered.add(visible.removeFirst());
        }
        ordered.addAll(visible);
        items.removeAll();items.addAll(ordered);
        return result;
    }
    private boolean editable(JsonNode i){
        return i.path("shareTime").asBoolean()&&i.path("sharePlace").asBoolean()&&!i.path("locked").asBoolean()
            &&"景点".equals(i.path("kind").asText())&&"计划中".equals(i.path("status").asText())&&i.hasNonNull("place");
    }
    @PutMapping("/{id}")
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public void save(@AuthenticationPrincipal Jwt jwt,@PathVariable String id,@RequestParam int version,
                     @RequestBody ObjectNode input) {
        String actor=jwt.getSubject(),user=actor;
        var rows=db.queryForList("SELECT revision,owner_id,content FROM trip WHERE id=? FOR UPDATE",key(id));
        if(rows.isEmpty()) conflict(version==0);
        else {
            user=rows.get(0).get("owner_id").toString();
            if(!actor.equals(user)){
                access(d.contact(actor,user)&&d.exists("SELECT actor FROM trip_guest WHERE trip_id=? AND actor=? AND permission='edit' AND state='accepted'",id,actor));
                input=merge(d.parse(rows.get(0).get("content").toString()),input);
            }
            conflict((int)rows.get(0).get("revision")==version);
        }
        var trip=only(input,"name days photo");
        trip.put("id",id).put("owner",user).put("version",version+1);
        required(trip,"name",120);
        require(str(trip,"photo",64).matches("[a-zA-Z0-9_-]+"));
        var dates=new LinkedHashSet<LocalDate>();
        var dayIds=new HashSet<String>();
        LocalDate last=null;
        for(var day:array(trip,"days",180)) {
            require(dayIds.add(key(str(day,"id",36))));
            var date=LocalDate.parse(str(day,"date",10));
            require(last==null || date.equals(last.plusDays(1)));
            dates.add(date); last=date;
        }
        require(!dates.isEmpty());
        var unique=new HashSet<String>();
        var items=trip.putArray("items");
        var rules=new HashMap<String,ArrayNode>();
        if(!actor.equals(user))rules.putAll(reminders.read(id,user));
        for(var raw:array(input,"items",1000)) {
            var i=only(raw,"id kind name place date start end zone toZone price currency costType note locked status shareTime sharePlace code from to terminal gate seat address meeting meetAt boarding stayMinutes transfer");
            String item=key(str(i,"id",36));
            require(unique.add(item));
            validate(i,dates);
            if(actor.equals(user))rules.put(item,array(raw,"reminders",7));
            items.add(i);
        }
        var backlog=trip.putArray("backlog");
        if(input.has("backlog"))for(var raw:array(input,"backlog",1000)){
            var i=only(raw,"id kind name place date start end zone toZone price currency costType note locked status shareTime sharePlace code from to terminal gate seat address meeting meetAt boarding stayMinutes transfer reminders");
            var available=new HashSet<LocalDate>();
            available.add(LocalDate.parse(str(i,"date",10)));
            if(i.hasNonNull("end"))available.add(local(number(i,"end"),zone(i,"toZone")));
            require(unique.add(key(str(i,"id",36))));
            validate(i,available);
            if(!i.has("reminders"))i.putArray("reminders");
            array(i,"reminders",7);
            backlog.add(i);
        }
        if(version==0) db.update("INSERT INTO trip(id,owner_id,revision,content) VALUES(?,?,1,?)",id,user,trip.toString());
        else db.update("UPDATE trip SET revision=revision+1,content=? WHERE id=?",trip.toString(),id);
        db.update("INSERT INTO trip_event VALUES(?,?,?,?)",id,actor,version+1,version==0?"创建行程":"调整了行程安排");
        d.ping(user);
        for(var member:db.queryForList("SELECT actor FROM trip_guest WHERE trip_id=? AND state='accepted'",String.class,id))d.ping(member);
        reminders.replace(trip,user,rules);
        reminders.rebuildMembers(trip);
    }

    @DeleteMapping("/{id}")
    @Transactional
    void delete(@AuthenticationPrincipal Jwt jwt,@PathVariable String id,@RequestParam int version){
        String actor=jwt.getSubject();
        var rows=db.queryForList("SELECT revision FROM trip WHERE id=? AND owner_id=? FOR UPDATE",Integer.class,key(id),actor);
        access(!rows.isEmpty());
        conflict(rows.get(0)==version);
        conflict(!d.exists("SELECT id FROM recruitment WHERE trip_id=?",id));
        conflict(!d.exists("SELECT owner_id FROM personal_document WHERE owner_id=? AND kind='journal' AND JSON_SEARCH(content,'one',?) IS NOT NULL",actor,id));
        for(var u:db.queryForList("SELECT actor FROM trip_guest WHERE trip_id=?",String.class,id))
            d.notifyUser(u,"一趟共享行程已由发起人删除","/trips");
        db.update("DELETE FROM reminder_task WHERE trip_id=?",id);
        db.update("DELETE FROM trip_rules WHERE trip_id=?",id);
        db.update("DELETE FROM trip WHERE id=? AND owner_id=?",id,actor);
    }

    @PutMapping("/{id}/reminders/{item}")
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public void rules(@AuthenticationPrincipal Jwt jwt,@PathVariable String id,@PathVariable String item,
                      @RequestParam int version,@RequestBody ObjectNode body) {
        String actor=jwt.getSubject(),user=actor;
        var rows=db.queryForList("SELECT content FROM trip WHERE id=? FOR UPDATE",String.class,key(id));
        access(!rows.isEmpty() && d.canRead(user,id));
        var trip=d.parse(rows.get(0));
        conflict(trip.path("version").asInt()==version);
        access(!user.equals(trip.path("owner").asText()));
        var visible=shared(trip);
        var rules=reminders.read(id,user);
        boolean found=false;
        for(var i:visible.path("items")) if(i.path("id").asText().equals(item) && i.path("shareTime").asBoolean()) found=true;
        access(found);
        rules.put(item,array(body,"reminders",7));
        reminders.replace(visible,user,rules);
    }

    static ObjectNode shared(ObjectNode trip) {
        var summary=only(trip,"id name owner version photo");
        var days=summary.putArray("days");
        trip.path("days").forEach(day->days.add(only(day,"date id")));
        var items=summary.putArray("items");
        for(var i:trip.path("items")) {
            boolean time=i.path("shareTime").asBoolean(), place=i.path("sharePlace").asBoolean();
            if(!time && !place) continue;
            var row=only(i,"id kind date status shareTime sharePlace locked");
            String kind=i.path("kind").asText();
            row.put("name",place && i.hasNonNull("place") && kind.equals("景点")?i.path("name").asText():kind)
                .put("price",0).put("currency","CNY").put("costType","预计").put("note","")
                .put("zone","Asia/Shanghai").put("toZone","Asia/Shanghai");
            if(time) row.setAll(only(i,"start end zone toZone"));
            if(place) {
                row.setAll(only(i,"place"));
                if(rides.contains(kind)) row.setAll(only(i,"from to"));
            }
            items.add(row);
        }
        return summary;
    }

    @PutMapping("/{id}/mark")
    @Transactional
    public void mark(@AuthenticationPrincipal Jwt jwt,@PathVariable String id,@RequestBody ObjectNode body) {
        String u=jwt.getSubject(),item=str(body,"item",36);
        var rows=db.queryForList("SELECT content FROM trip WHERE id=? FOR UPDATE",String.class,key(id));
        access(!rows.isEmpty()&&d.canRead(u,id));
        var t=d.parse(rows.get(0));
        conflict(t.path("version").asLong()==number(body,"version"));
        if(!u.equals(t.path("owner").asText())) t=shared(t);
        require(body.path("active").isBoolean());
        if(!body.path("active").asBoolean()){
            db.update("DELETE FROM trip_mark WHERE actor=? AND trip_id=? AND item_id=?",u,id,item);
            return;
        }
        String place=null;
        if(!item.isEmpty()){
            JsonNode stop=null;
            for(var i:t.path("items"))if(i.path("id").asText().equals(item))stop=i;
            require(stop!=null&&!"已取消".equals(stop.path("status").asText()));
            place=stop.path("place").asText(null);
            if("".equals(place))place=null;
        }
        db.update("INSERT INTO trip_mark VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE marked=VALUES(marked),place_id=VALUES(place_id)",u,id,item,System.currentTimeMillis(),place);
    }

    @PostMapping("/{id}/proposal")
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public ObjectNode proposal(@AuthenticationPrincipal Jwt jwt,@PathVariable String id,@RequestBody ObjectNode body) {
        String u=jwt.getSubject(),item=key(str(body,"item",36)),target=required(body,"place",32);
        d.place(target);
        var rows=db.queryForList("SELECT content FROM trip WHERE id=? AND owner_id=? FOR UPDATE",String.class,key(id),u);
        access(!rows.isEmpty());
        var trip=d.parse(rows.get(0));
        int version=trip.path("version").asInt();
        conflict(number(body,"version")==version);
        ObjectNode old=null;
        for(var i:trip.path("items"))if(i.path("id").asText().equals(item))old=(ObjectNode)i;
        conflict(old!=null && !old.path("locked").asBoolean() && "景点".equals(old.path("kind").asText()) &&
            old.path("status").asText().equals("计划中")&&!old.path("place").asText().equals(target));
        String date=old.path("date").asText();
        long start=old.path("start").asLong(),end=old.path("end").asLong(start+60000);
        conflict(start==0?!LocalDate.parse(date).isBefore(LocalDate.now(zone(old,"zone"))):
            old.path("end").asLong(start)>System.currentTimeMillis());
        for(var i:trip.path("items")){
            if(i==old || i.path("status").asText().equals("已取消")) continue;
            conflict(!(date.equals(i.path("date").asText())&&target.equals(i.path("place").asText())));
            long other=i.path("start").asLong();
            if(start!=0 && other!=0 && !i.path("kind").asText().equals("住宿"))
                conflict(other>=end || start>=i.path("end").asLong(other+60000));
        }
        String fields="id name place date start end price currency";
        var result=d.mapper.createObjectNode().put("version",version);
        result.set("before",only(old,fields));
        old.put("place",target).put("name",db.queryForObject("SELECT name FROM place WHERE id=?",String.class,target))
            .put("price",0).put("costType","预计");
        result.set("after",only(old,fields));
        if(body.path("apply").isBoolean()&&body.path("apply").asBoolean()){
            trip.put("version",version+1);
            db.update("UPDATE trip SET revision=revision+1,content=? WHERE id=?",trip.toString(),id);
            db.update("INSERT INTO trip_event VALUES(?,?,?,?)",id,u,version+1,"应用了助手调整");
            for(String actor:db.queryForList("SELECT actor FROM trip_guest WHERE trip_id=? AND state='accepted'",String.class,id))d.ping(actor);
            reminders.replace(trip,u,reminders.read(id,u));
            reminders.rebuildMembers(trip);
        }
        return result;
    }

    ArrayNode trips(String user) {
        var trips=d.mapper.createArrayNode();
        var rows=db.queryForList("""
            SELECT t.content FROM trip t WHERE t.owner_id=? OR EXISTS(SELECT actor FROM trip_guest g WHERE g.trip_id=t.id AND g.actor=? AND g.state='accepted') OR EXISTS(
              SELECT 1 FROM recruitment r JOIN membership m ON m.team=r.id WHERE r.trip_id=t.id AND m.actor=?)
              ORDER BY t.created DESC
            """,String.class,user,user,user);
        for(var row:rows) {
            var trip=d.parse(row);
            String tid=trip.path("id").asText(),owner=trip.path("owner").asText();
            if(!owner.equals(user)){
                if(!d.contact(user,owner))continue;
                trip=shared(trip);
                var role=db.queryForList("SELECT permission FROM trip_guest WHERE trip_id=? AND actor=? AND state='accepted'",String.class,tid,user);
                if(!role.isEmpty())trip.put("role",role.get(0));
            }
            if(owner.equals(user)||trip.has("role")){
                var people=trip.putArray("participants");
                for(var r:db.queryForList("SELECT a.id,a.nickname,a.avatar,g.permission,g.state FROM trip_guest g JOIN account a ON g.actor=a.id WHERE trip_id=? AND (state='accepted' OR expires>?)",tid,System.currentTimeMillis())){
                    if(!owner.equals(user)&&!"accepted".equals(r.get("state")))continue;
                    people.addObject().put("id",r.get("id").toString()).put("name",r.get("nickname").toString()).put("avatar",r.get("avatar").toString()).put("role",r.get("permission").toString()).put("state",r.get("state").toString());
                }
                var history=trip.putArray("changes");
                db.query("SELECT nickname,revision,summary FROM trip_event e JOIN account a ON e.actor=a.id WHERE trip_id=? ORDER BY revision DESC LIMIT 10",(RowCallbackHandler)r->history.add(r.getString(1)+" · v"+r.getInt(2)+" · "+r.getString(3)),tid);
            }
            var rules=reminders.read(trip.path("id").asText(),user);
            for(var i:trip.path("items")) ((ObjectNode)i).set("reminders",rules.getOrDefault(i.path("id").asText(),d.mapper.createArrayNode()));
            if(trip.path("owner").asText().equals(user)){
                var subs=db.queryForList("SELECT expires FROM calendar_subscription WHERE actor=? AND trip_id=? AND expires>?",Long.class,user,trip.path("id").asText(),System.currentTimeMillis());
                if(!subs.isEmpty())trip.put("subscription",subs.get(0));
            }
            var checkins=trip.putObject("checkins");
            for(var m:db.queryForList("SELECT item_id,marked,place_id FROM trip_mark WHERE actor=? AND trip_id=?",user,trip.path("id").asText())){
                String item=m.get("item_id").toString();
                if(item.isEmpty())trip.put("archived",true);
                else for(var i:trip.path("items"))if(item.equals(i.path("id").asText()) &&
                    Objects.equals(Objects.toString(m.get("place_id"),""),i.path("place").asText("")))
                    checkins.put(item,((Number)m.get("marked")).longValue());
            }
            trips.add(trip);
        }
        return trips;
    }
}
