package cn.vista;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;
import org.springframework.jdbc.core.RowCallbackHandler;

// Inputs are limited to visible publications, explicit feedback and the user's own library.
final class Discovery {
    private record Candidate(ObjectNode post,String author,String place,String kind,double score,String reason){}
    private static Set<String> values(JsonNode list){
        var result=new LinkedHashSet<String>();list.forEach(v->result.add(v.asText()));return result;
    }
    private static Set<String> tags(JsonNode p){
        var result=values(p.path("tags"));result.add(p.path("theme").asText());result.remove("");return result;
    }
    static void rank(TravelData d,String u,ArrayNode posts,ObjectNode me){
        var settings=d.db.queryForList("SELECT content FROM personal_document WHERE owner_id=? AND kind='settings'",String.class,u);
        var prefs=settings.isEmpty()?d.mapper.createObjectNode():d.parse(settings.get(0));
        boolean personal=!prefs.path("noPersonal").asBoolean();
        var blocked=values(prefs.path("blocked"));
        blocked.addAll(d.db.queryForList("""
            SELECT owner_id FROM personal_document WHERE kind='settings' AND JSON_CONTAINS(content,JSON_QUOTE(?),'$.blocked')
            UNION SELECT actor FROM account_state WHERE suspended OR closed IS NOT NULL
            """,String.class,u));
        var hidden=new HashSet<String>(); var interests=new HashSet<String>();
        d.db.query("SELECT topic,preference FROM content_preference WHERE account_id=?",
          (RowCallbackHandler)r->("hide".equals(r.getString(2))?hidden:interests).add(r.getString(1)),u);
        var skipped=values(prefs.path("skipped"));
        var likes=values(me.path("likes"));var saves=values(me.path("favorites"));var follows=values(me.path("follows"));
        var read=new HashMap<String,Long>();var places=new HashMap<String,Long>();
        long now=System.currentTimeMillis();
        if(personal)d.db.query("SELECT kind,term,occurred FROM library_event WHERE actor=? AND kind IN ('place','post') AND occurred>? ORDER BY occurred DESC LIMIT 300",
            (RowCallbackHandler)r->("place".equals(r.getString(1))?places:read).put(r.getString(2),r.getLong(3)),u,now-2592000000L);
        var affinity=new HashMap<String,Double>();
        var pool=new ArrayList<ObjectNode>();
        for(var p:posts){
            String author=p.path("author").asText(),id=p.path("id").asText();
            if(blocked.contains(author)||p.path("audience").asText().equals("personal")||
                (!author.equals(u)&&!Collections.disjoint(hidden,tags(p))))continue;
            if(!skipped.contains(id))pool.add((ObjectNode)p);
            if(!personal||author.equals(u))continue;
            double weight=skipped.contains(id)?-4:(likes.contains(id)?1.3:0)+(saves.contains(id)?2:0)
                +.45*decay(read.get(id),now);
            for(String t:tags(p))affinity.merge(t,weight,Double::sum);
        }
        var seen = new HashSet<>(d.db.queryForList(
            "SELECT publication_id FROM discovery_seen WHERE actor=?", String.class, u));
        for (var p : posts) {
            var item = (ObjectNode) p;
            if (seen.contains(item.path("id").asText())) item.put("seen",true);
        }
        var candidates=new ArrayList<Candidate>();
        for(var p:pool){
            var topics=tags(p);
            String id=p.path("id").asText(),author=p.path("author").asText(),place=p.path("place").asText();
            double age=Math.max(0,now-p.path("createdAt").asLong())/3600000.0;
            double heat=Math.min(2.5,Math.log1p(p.path("likes").asInt()+2*p.path("comments").size())/(1+age/96));
            double score=1.8/(1+age/36)+heat;
            String reason=heat>1?"近期讨论较多":"近期分享";
            if(personal){
                double learned=0;
                for(String t:topics)learned+=Math.tanh(affinity.getOrDefault(t,0.0)/3);
                score+=Math.max(-2.5,Math.min(2,learned*1.4))-2.8*decay(read.get(id),now);
                if(learned>.25)reason="与你互动过的主题相近";
                if(places.containsKey(place)){score+=1.25*decay(places.get(place),now);reason="你看过这个目的地";}
                if(follows.contains(author)){score+=1.7;reason="你关注的作者";}
                topics.retainAll(interests);
                if(!topics.isEmpty()){score+=2.5+Math.min(1,(topics.size()-1)*.5);reason="偏好 · "+topics.iterator().next();}
            }
            // Keep seen items available for explicit browsing, without affecting unseen diversity.
            if (seen.contains(id)) score -= 1000;
            candidates.add(new Candidate(p,author,place,p.path("kind").asText(),score,reason));
        }
        candidates.sort(Comparator.comparingDouble(Candidate::score).reversed());
        // Bounded greedy reranking. Stable ties follow the chronological feed.
        var recent=new ArrayDeque<Candidate>();
        int position=0;
        while(!candidates.isEmpty() && position<100){
            int best=0;double max=Double.NEGATIVE_INFINITY;
            for(int i=0;i<Math.min(50,candidates.size());i++){
                var c=candidates.get(i);double score=c.score;double k=1;
                for(var prev:recent){
                    if(c.author.equals(prev.author))score-=2.4*k;
                    if(c.place.equals(prev.place))score-=1.1*k;
                    if(c.kind.equals(prev.kind))score-=.45*k;
                    k*=.55;
                }
                if(score>max){max=score;best=i;}
            }
            var c=candidates.remove(best);
            c.post.put("position",++position).put("reason",c.reason);
            recent.addFirst(c);if(recent.size()>4)recent.removeLast();
        }
        for(var c:candidates)c.post.put("position",++position).put("reason",c.reason);
    }
    static double decay(Long at,long now){return at==null?0:Math.exp(-Math.max(0,now-at)/604800000.0);}
}
