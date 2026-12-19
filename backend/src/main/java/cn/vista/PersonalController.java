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
@RequestMapping("/api/v1/me/documents")
class PersonalController {
    final TravelData d;
    PersonalController(TravelData d) { this.d=d; }

    @GetMapping
    ObjectNode read(@AuthenticationPrincipal Jwt jwt) {
        var docs=d.mapper.createObjectNode();
        d.db.query("SELECT kind,revision,content FROM personal_document WHERE owner_id=?", (RowCallbackHandler) r->{
            var doc=d.parse(r.getString(3));
            if("journal".equals(r.getString(1))) normalize(doc,jwt.getSubject());
            docs.putObject(r.getString(1)).put("revision",r.getInt(2)).set("data",doc);
        },jwt.getSubject());
        return docs;
    }

    @PutMapping("/{kind}")
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public ObjectNode save(@AuthenticationPrincipal Jwt jwt,@PathVariable String kind,@RequestParam int revision,
                           @RequestBody ObjectNode body) {
        String u=jwt.getSubject();
        require(body.toString().length()<4000000);
        var old=d.db.queryForList("SELECT content FROM personal_document WHERE owner_id=? AND kind=? AND revision=? FOR UPDATE",
            String.class,u,kind,revision);
        conflict(revision==0 || !old.isEmpty());
        switch(kind) {
            case "journal" -> journal(body,u,old.isEmpty()?d.mapper.createObjectNode():d.parse(old.get(0)));
            case "settings" -> {
                body.retain("hideJournal","hideBadge","quietReminders","lightGlass","darkGlass","blocked","noPersonal","skipped");
                if(body.has("skipped"))for(var v:array(body,"skipped",500)) key(v.asText());
                if(body.has("blocked")) for(var v:array(body,"blocked",5000)) key(v.asText());
                for(String flag:List.of("hideJournal","hideBadge","quietReminders","noPersonal"))
                    if(body.has(flag)) require(body.get(flag).isBoolean());
                for(String key:List.of("lightGlass","darkGlass")) if(body.has(key)) {
                    var n=body.get(key); require(n.isNumber() && n.asDouble()>=0 && n.asDouble()<=1.5);
                }
            }
            case "drafts" -> {
                for(var draft:body) for(var image:array(draft,"images",3)) d.photo(u,image.asText(),false);
            }
            default -> require(false);
        }
        if(revision==0) d.db.update("INSERT INTO personal_document VALUES(?,?,1,?)",u,kind,body.toString());
        else conflict(d.db.update("UPDATE personal_document SET content=?,revision=revision+1 WHERE owner_id=? AND kind=? AND revision=?",
            body.toString(),u,kind,revision)==1);
        var response=d.mapper.createObjectNode().put("revision",revision+1);
        response.set("data",body);
        return response;
    }

    // A lost association cannot erase a private memory or its place snapshot.
    void normalize(ObjectNode doc,String u) {
        var linked=new HashMap<String,Set<String>>();
        d.db.query("""
            SELECT id,owner_id,content FROM trip t WHERE owner_id=? OR EXISTS(
              SELECT 1 FROM membership m JOIN recruitment r ON m.team=r.id WHERE m.actor=? AND r.trip_id=t.id)
            """,(RowCallbackHandler) r->{
            var trip=d.parse(r.getString(3));
            if(!u.equals(r.getString(2))) trip=TripController.shared(trip);
            var ids=new HashSet<String>();
            for(var item:trip.path("items")) ids.add(item.path("id").asText());
            linked.put(r.getString(1),ids);
        },u,u);
        if(doc.path("trashUntil").asLong()<=System.currentTimeMillis()) doc.remove(List.of("trash","trashUntil"));
        var entries=new ArrayList<JsonNode>();
        doc.path("entries").forEach(entries::add);
        doc.path("drafts").forEach(entries::add);
        if(doc.has("trash")) entries.add(doc.get("trash"));
        for(var entry:entries) {
            require(entry.isObject());
            var e=(ObjectNode)entry;
            var items=linked.get(e.path("tripId").asText());
            if(items==null) e.putNull("tripId");
            if(items==null || !items.contains(e.path("tripItemId").asText())) e.putNull("tripItemId");
        }
    }

    void journal(ObjectNode doc,String u,ObjectNode prior) {
        require(doc.path("version").asInt()==1 && doc.path("drafts").isObject() && doc.path("covers").isObject());
        var ids=new HashSet<String>();
        for(var e:array(doc,"entries",10000)) {
            entry(e,u,false); require(ids.add(e.path("id").asText()));
        }
        doc.get("drafts").fields().forEachRemaining(pair->{
            entry(pair.getValue(),u,true);
            require(pair.getKey().equals(pair.getValue().path("id").asText()));
        });
        if(doc.has("trash")) {
            var trash=doc.get("trash");
            entry(trash,u,false);
            require(!ids.contains(trash.path("id").asText()));
            if(trash.equals(prior.get("trash"))) doc.set("trashUntil",prior.get("trashUntil"));
            else {
                require(prior.path("entries").isArray() && ((ArrayNode)prior.path("entries")).findValuesAsText("id").contains(trash.path("id").asText()));
                doc.put("trashUntil",System.currentTimeMillis()+15000);
            }
        } else doc.remove("trashUntil");
        doc.get("covers").fields().forEachRemaining(pair->{
            var cover=pair.getValue();
            if(!"loose".equals(pair.getKey()) && !cover.equals(prior.path("covers").get(pair.getKey())))
                access(d.canRead(u,key(pair.getKey())));
            str(cover,"title",120);
            var photo=str(cover,"photo",100);
            if(!photo.isEmpty()) d.photo(u,photo,true);
        });
        normalize(doc,u);
    }
    void entry(JsonNode e,String u,boolean draft) {
        key(str(e,"id",36)); access(u.equals(e.path("ownerId").asText()));
        if(!draft) {
            LocalDate.parse(str(e,"day",10)); LocalTime.parse(str(e,"time",5)); TripController.zone(e,"zone");
        }
        str(e,"place",500);
        int count=0;
        var ids=new HashSet<String>();
        boolean content=false;
        for(var block:array(e,"blocks",300)) {
            require(ids.add(key(str(block,"id",36))));
            switch(str(block,"kind",10)) {
                case "photo" -> {
                    d.photo(u,str(block,"src",100),true);
                    str(block,"caption",2000);
                    count++; content=true;
                }
                case "body","memo" -> content |= !str(block,"text",20000).isBlank();
                default -> require(false);
            }
        }
        require(count<=9 && (draft || content));
    }
}
