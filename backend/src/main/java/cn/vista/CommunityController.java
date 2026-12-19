package cn.vista;

import static cn.vista.TravelData.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/me")
class CommunityController {
    final TravelData d;
    final JdbcTemplate db;
    final DiscussionController discussion; final VicinityController vicinity;
    CommunityController(TravelData d,DiscussionController discussion,VicinityController vicinity) { this.vicinity=vicinity; this.discussion=discussion; this.d=d; db=d.db; }

    static final Map<String,List<String>> fields = Map.of(
        "能见度",List.of("清晰","一般","很低"),"降雨雪",List.of("无","雨","雪"),
        "拥挤",List.of("人少","人多"),"排队",List.of("无排队","排队中"),"停车",List.of("有空位","已满"),
        "路况",List.of("畅通","拥堵"),"设施",List.of("可使用","维护中"));

    @PostMapping("/discovery/seen")
    @Transactional
    public void seen(@AuthenticationPrincipal Jwt jwt, @RequestBody ArrayNode posts) {
        require(!posts.isEmpty() && posts.size() <= 100);
        String viewer = jwt.getSubject();
        var ids = new TreeSet<String>();
        posts.forEach(id -> ids.add(key(id.asText())));
        var params = new ArrayList<Object>(List.of(viewer, viewer, viewer));
        params.addAll(ids);
        db.update("""
            INSERT INTO discovery_seen(actor,publication_id)
            SELECT ?, p.id FROM publication p WHERE p.kind='post' AND
            """ + ExploreController.VISIBLE + " AND p.id IN (" +
            String.join(",",Collections.nCopies(ids.size(),"?")) +
            ") ORDER BY p.id ON DUPLICATE KEY UPDATE actor=discovery_seen.actor",params.toArray());
    }

    @PostMapping("/observations")
    @Transactional
    public void observe(@AuthenticationPrincipal Jwt jwt, @RequestBody ObjectNode body) {
        String u=jwt.getSubject();
        var o=only(body,"id place spot text fields images observedAt");
        String point=str(o,"spot",32), place=required(o,"place",32);
        require(point.isEmpty() || d.exists("SELECT id FROM spot WHERE BINARY id=? AND BINARY place_id=?",point,place));
        var values=o.path("fields");
        require(values.isObject() && (!str(o,"text",160).isBlank() || !values.isEmpty()));
        values.fields().forEachRemaining(e -> require(fields.containsKey(e.getKey()) &&
            ("未知".equals(e.getValue().asText()) || fields.get(e.getKey()).contains(e.getValue().asText()))));
        long at=number(o,"observedAt"), now=System.currentTimeMillis();
        require(at<=now && now-at<=86400000);
        db.queryForObject("SELECT id FROM account WHERE id=? FOR UPDATE",String.class,u);
        if(db.queryForObject("SELECT COUNT(*) FROM publication WHERE author=? AND kind='moment' AND created>?",Integer.class,u,now-300000)>=8)
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        vicinity.check(u,place,point,body);
        o.put("backfill",now-at>900000);
        publish(u,o,"moment",at,3);
        if(now-at<=900000){
            for(String follower:db.queryForList("SELECT actor FROM destination_mark WHERE place_id=? AND following AND actor<>? AND (notify_from IS NULL OR notify_from<=?) AND (notify_until IS NULL OR notify_until>?)",String.class,place,u,now,now)){
                if(d.contact(follower,u))d.notifyUser(follower,db.queryForObject("SELECT name FROM place WHERE id=?",String.class,place)+" 有新的现场近况","/places/"+place+"?highlight="+o.path("id").asText());
            }
        }
        String prior=body.path("responding").asText("");
        if (!prior.isEmpty()) {
            var prev=lock(prior,"moment",u);
            access(!u.equals(prev.path("user").asText()));
            require(point.equals(prev.path("spot").asText()) && place.equals(prev.path("place").asText()));
            react(prior,u,"changed",true);
        }
    }

    @PostMapping("/posts")
    @Transactional
    public void post(@AuthenticationPrincipal Jwt jwt, @RequestBody ObjectNode body) {
        var p=only(body,"id kind tags title body theme images place");
        required(p,"title",44);
        str(p,"body",2000);
        require(List.of("攻略","安利","避雷","摄影","徒步","人文","美食","海边","日记","探店","住宿","避坑").contains(str(p,"theme",10)));
        var tags=new HashSet<String>();
        for(var tag:array(p,"tags",5)) {
            String value=tag.asText();
            require(tag.isTextual() && !value.isBlank() && value.codePointCount(0,value.length())<=12 && tags.add(value));
        }
        var route=p.putArray("route");
        String kind=str(p,"kind",4);
        if ("行程".equals(kind)) {
            var days=array(body,"stages",180);
            for(var day:days) {
                require(day.isArray() && !day.isEmpty() && day.size()<=100);
                for(var stop:day) { require(stop.isTextual()); d.place(stop.asText()); route.add(stop); }
            }
            require(!route.isEmpty() && route.get(0).equals(p.get("place")));
            p.set("stages",days);
        } else {
            route.add(str(p,"place",32));
            if ("手帐".equals(kind)) {
                var excerpts=array(body,"excerpts",200);
                for(var t:excerpts) require(t.isTextual() && t.asText().length()<=20000);
                p.set("excerpts",excerpts);
            } else require("笔记".equals(kind) && !p.path("body").asText().isBlank());
        }
        require(!array(p,"images",9).isEmpty());
        String audience=body.path("audience").asText("community");
        require(List.of("community","followers","personal","public").contains(audience));
        publish(jwt.getSubject(),p,"post",null,"笔记".equals(kind)?3:9);
        db.update("UPDATE publication SET audience=? WHERE id=?",audience,p.path("id").asText());
    }

    private void publish(String u,ObjectNode p,String type,Long observed,int max) {
        String id=key(str(p,"id",36)), place=str(p,"place",32);
        d.place(place);
        long now=System.currentTimeMillis();
        p.put("createdAt",now).put(observed==null?"author":"user",u);
        db.update("INSERT INTO publication(id,author,kind,place_id,observed,created,content) VALUES(?,?,?,?,?,?,?)",
            id,u,type,place,observed,now,p.toString());
        for(var image:array(p,"images",max)) {
            require(image.isTextual());
            String ref=image.asText();
            d.photo(u,ref,false);
            if(ref.startsWith("media:")) {
                access(!d.exists("SELECT id FROM team_record WHERE photo_id=?",ref.substring(6)));
                db.update("INSERT INTO published_photo VALUES(?,?)",id,ref.substring(6));
            }
            else require(observed==null && d.exists("SELECT id FROM place WHERE photo=?",ref));
        }
    }
    private ObjectNode lock(String id,String kind,String user) {
        var rows=db.queryForList("SELECT p.content FROM publication p WHERE p.id=? AND p.kind=? AND "+ExploreController.VISIBLE+" FOR UPDATE",
            String.class,key(id),kind,user,user);
        if(rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return d.parse(rows.get(0));
    }
    @DeleteMapping("/publications/{id}")
    void remove(@AuthenticationPrincipal Jwt jwt,@PathVariable String id) {
        access(db.update("UPDATE publication SET withdrawn=TRUE WHERE id=? AND author=?",key(id),jwt.getSubject())==1);
    }

    private void react(String id,String u,String kind,boolean on) {
        if(on) db.update("INSERT INTO reaction VALUES(?,?,?) ON DUPLICATE KEY UPDATE actor=actor",id,u,kind);
        else db.update("DELETE FROM reaction WHERE publication_id=? AND actor=? AND kind=?",id,u,kind);
    }
    @PutMapping("/publications/{id}/{kind}")
    @Transactional
    public void feedback(@AuthenticationPrincipal Jwt jwt,@PathVariable String id,@PathVariable String kind,
                         @RequestParam boolean active) {
        boolean post=List.of("likes","favorites").contains(kind);
        require(post || List.of("reports","helpful","changed").contains(kind));
        var p=lock(id,post?"post":"moment",jwt.getSubject());
        String u=jwt.getSubject();
        if(!post) access(!u.equals(p.path("user").asText()));
        if(!active && kind.equals("favorites"))
            db.update("DELETE s FROM saved_item s JOIN saved_folder f ON f.id=s.folder WHERE f.actor=? AND s.publication_id=?",u,id);
        react(id,u,kind,active);
        if(kind.equals("reports")){
            if(active)db.update("INSERT IGNORE INTO content_report(id,actor,publication_id,reason,submitted) VALUES(?,?,?,'现场信息待核实',?)",id(),u,id,System.currentTimeMillis());
            else db.update("DELETE FROM content_report WHERE publication_id=? AND actor=? AND resolved IS NULL",id,u);
        }
    }

    @PutMapping("/following/{id}")
    void follow(@AuthenticationPrincipal Jwt jwt,@PathVariable String id,@RequestParam boolean active) {
        String u=jwt.getSubject();
        require(!u.equals(key(id)) && d.exists("SELECT id FROM account WHERE id=?",id));
        if(active) db.update("INSERT INTO following VALUES(?,?) ON DUPLICATE KEY UPDATE actor=actor",u,id);
        else db.update("DELETE FROM following WHERE actor=? AND target=?",u,id);
    }

    void feed(String user,ObjectNode result,ObjectNode me) {
        var posts=result.putArray("posts");
        var moments=result.putArray("observations");
        var index=new HashMap<String,ObjectNode>();
        db.query("SELECT id,kind,content,audience FROM publication p WHERE "+ExploreController.VISIBLE+" AND (observed IS NULL OR observed>=?) ORDER BY created DESC,id",
            (RowCallbackHandler) r -> {
                var n=d.parse(r.getString(3));
                index.put(r.getString(1),n);
                if("post".equals(r.getString(2))) {
                    n.put("audience",r.getString(4));
                    n.putArray("comments"); n.put("likes",0); posts.add(n);
                } else {
                    for(String k:List.of("reports","helpful","changed")) n.putArray(k);
                    moments.add(n);
                }
            },user,user,System.currentTimeMillis()-86400000);
        db.query("SELECT publication_id,actor,kind FROM reaction WHERE actor=? OR kind NOT IN ('favorites','reports')",
            (RowCallbackHandler) r -> {
                String id=r.getString(1), actor=r.getString(2), kind=r.getString(3);
                var n=index.get(id);
                if(n==null) return;
                if(kind.equals("likes") || kind.equals("favorites")) {
                    if(actor.equals(user)) me.withArray(kind).add(id);
                    else n.put("likes",n.path("likes").asInt()+1);
                } else n.withArray(kind).add(actor);
            },user);
        discussion.read(user,result,index);
        db.queryForList("SELECT target FROM following WHERE actor=?",String.class,user).forEach(me.withArray("follows")::add);
        Discovery.rank(d,user,posts,me);
    }
}
