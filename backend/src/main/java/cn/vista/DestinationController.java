package cn.vista;

import static cn.vista.TravelData.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/me")
class DestinationController {
    final TravelData d;
    final JdbcTemplate db;
    DestinationController(TravelData d){this.d=d;db=d.db;}

    @GetMapping("/bulletins")
    List<Map<String,Object>> notices(){
        return db.queryForList("SELECT id,place_id place,message,created,expires,source_url source FROM bulletin WHERE NOT revoked AND expires>? ORDER BY created DESC",System.currentTimeMillis());
    }

    @GetMapping("/destinations")
    List<Map<String,Object>> marks(@AuthenticationPrincipal Jwt jwt){
        return db.queryForList("""
            SELECT place_id place,IF(wanted,1,0) wanted,visited,IF(tracked,1,0) tracked,notify_from starts,notify_until ends,IF(following AND (notify_until IS NULL OR notify_until>?),1,0) following,rating,feedback,CONCAT('media:',photo_id) photo
            FROM destination_mark WHERE actor=?
            """,System.currentTimeMillis(),jwt.getSubject());
    }

    @GetMapping("/destinations/{place}")
    List<Map<String,Object>> ratings(@PathVariable String place){
        return db.queryForList("""
            SELECT a.nickname name,m.actor,m.rating,m.feedback,m.changed,CONCAT('media:',m.photo_id) photo
            FROM destination_mark m JOIN account a ON a.id=m.actor
            WHERE m.place_id=? AND m.rating IS NOT NULL ORDER BY m.changed DESC LIMIT 100
            """,place);
    }

    @PutMapping("/destinations/{place}/{kind}")
    @Transactional
    public void mark(@AuthenticationPrincipal Jwt jwt,@PathVariable String place,@PathVariable String kind,@RequestBody ObjectNode b){
        String u=jwt.getSubject();d.place(place);
        db.update("INSERT INTO destination_mark(actor,place_id) VALUES(?,?) ON DUPLICATE KEY UPDATE actor=actor",u,place);
        long now=System.currentTimeMillis();
        switch(kind){
            case "following" -> {
                require(b.path("active").isBoolean());
                boolean active=b.path("active").asBoolean();
                Long from=active&&b.hasNonNull("starts")?number(b,"starts"):null;
                Long until=active&&b.hasNonNull("ends")?number(b,"ends"):null;
                require((from==null&&until==null)||(from!=null&&until!=null&&until>now&&from<until&&until-from<=604800000L));
                db.update("UPDATE destination_mark SET following=?,notify_from=?,notify_until=? WHERE actor=? AND place_id=?",active,from,until,u,place);
            }
            case "wanted","tracked","visited" -> {
                require(b.path("active").isBoolean());
                boolean active=b.path("active").asBoolean();
                if(kind.equals("visited")){
                    if(!active)conflict(!d.exists("SELECT actor FROM destination_mark WHERE actor=? AND place_id=? AND rating IS NOT NULL",u,place));
                    db.update("UPDATE destination_mark SET visited=IF(?,COALESCE(visited,?),NULL) WHERE actor=? AND place_id=?",active,now,u,place);
                }else db.update("UPDATE destination_mark SET "+kind+"=? WHERE actor=? AND place_id=?",active,u,place);
            }
            case "rate" -> {
                long rating=number(b,"rating");require(rating<=5);
                String photo=str(b,"photo",64);
                if(!photo.isBlank()){require(photo.startsWith("media:"));d.photo(u,photo,false);
                    access(!d.exists("SELECT id FROM team_record WHERE photo_id=?",photo.substring(6)) &&
                           !d.exists("SELECT media_id FROM published_photo WHERE media_id=?",photo.substring(6)));}
                db.update("""
                    UPDATE destination_mark SET rating=?,feedback=?,photo_id=?,changed=?,visited=IF(?,COALESCE(visited,?),visited)
                    WHERE actor=? AND place_id=?
                    """,rating==0?null:rating,rating==0?null:required(b,"feedback",400),
                    rating==0||photo.isBlank()?null:photo.substring(6),now,rating>0,now,u,place);
            }
            default -> require(false);
        }
    }
}
