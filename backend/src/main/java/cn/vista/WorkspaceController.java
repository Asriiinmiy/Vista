package cn.vista;

import static cn.vista.TravelData.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;
import org.springframework.jdbc.core.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/me")
class WorkspaceController {
    final TravelData d;
    final CommunityController community;
    final TeamController teams;
    final TripController trips;
    WorkspaceController(TravelData d,CommunityController community,TeamController teams,TripController trips) {
        this.d=d; this.community=community; this.teams=teams; this.trips=trips;
    }

    @GetMapping("/workspace")
    @Transactional(readOnly=true)
    public ObjectNode workspace(@AuthenticationPrincipal Jwt jwt) {
        String u=jwt.getSubject();
        var result=d.mapper.createObjectNode();
        var users=result.putArray("users");
        var me=d.mapper.createObjectNode();
        d.db.query("""
            SELECT id,nickname,avatar FROM account a WHERE id=? OR
             EXISTS(SELECT 1 FROM trip_guest g JOIN trip t ON g.trip_id=t.id WHERE t.owner_id=a.id AND g.actor=? AND g.state='accepted') OR
             EXISTS(SELECT 1 FROM publication WHERE author=a.id AND NOT withdrawn) OR
             EXISTS(SELECT 1 FROM post_comment WHERE actor=a.id) OR
             EXISTS(SELECT 1 FROM recruitment WHERE owner_id=a.id) OR
             EXISTS(SELECT 1 FROM following WHERE actor=? AND target=a.id) OR
             EXISTS(SELECT 1 FROM application x JOIN recruitment r ON r.id=x.team WHERE x.actor=a.id AND r.owner_id=?) OR
             EXISTS(SELECT 1 FROM membership x JOIN membership y ON x.team=y.team WHERE x.actor=a.id AND y.actor=?) OR
             EXISTS(SELECT 1 FROM team_chat c JOIN membership y ON c.team=y.team WHERE c.actor=a.id AND y.actor=?)
            """,(RowCallbackHandler) r->{
            String id=r.getString(1);
            var row=u.equals(id)?me:d.mapper.createObjectNode();
            row.put("id",id).put("name",r.getString(2)).put("avatar",r.getString(3));
            for(String k:List.of("favorites","likes","follows")) row.putArray(k);
            users.add(row);
        },u,u,u,u,u,u);
        access(!me.isEmpty());
        var scores=new HashMap<String,Map<String,Object>>();
        for(var score:d.db.queryForList("""
            SELECT recipient,COUNT(*) votes,ROUND(AVG(score),1) stars FROM peer_review
            WHERE NOT hidden AND (appeal IS NULL OR decision IS NOT NULL)
            GROUP BY recipient HAVING COUNT(*)>=3
            """))scores.put(score.get("recipient").toString(),score);
        for(var user:users){
            var score=scores.get(user.path("id").asText());
            if(score!=null)((ObjectNode)user).put("reputation",score.get("stars")+" 分 · "+score.get("votes")+" 次同行评价");
        }
        community.feed(u,result,me);
        result.set("mates",teams.teams(u));
        result.set("trips",trips.trips(u));
        var messages=result.putArray("messages");
        d.db.query("SELECT id,sent,ends_at,content,url,seen FROM inbox WHERE recipient=? ORDER BY sent DESC",
            (RowCallbackHandler) r->{ messages.addObject().put("id",r.getString(1)).put("user",u)
                .put("at",r.getLong(2)).put("ends",r.getLong(3)).put("text",r.getString(4))
                .put("url",r.getString(5)).put("read",r.getBoolean(6)); },u);
        return result;
    }

    @PutMapping("/read")
    void read(@AuthenticationPrincipal Jwt jwt,@RequestBody ObjectNode body) {
        for(var id:array(body,"ids",1000)) d.db.update("UPDATE inbox SET seen=TRUE WHERE recipient=? AND id=?",jwt.getSubject(),id.asText());
    }
}
