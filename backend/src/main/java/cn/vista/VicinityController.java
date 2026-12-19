package cn.vista;
import static cn.vista.TravelData.*;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.web.bind.annotation.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;

@RestController
@RequestMapping("/api/v1/me")
class VicinityController {
    final TravelData d;
    VicinityController(TravelData d){this.d=d;}
    record Proof(String actor,String place,String spot,long taken,String site){}
    final Map<String,Proof> proofs=new ConcurrentHashMap<>();
    static final long LIFE=120000;
    record Site(double lat,double lng,int radius){}
    Site site(String place,String point){
        var rows=d.db.query("SELECT lat,lng,radius FROM vicinity WHERE BINARY place_id=? AND BINARY point=?",
            (r,n)->new Site(r.getDouble(1),r.getDouble(2),r.getInt(3)),place,point);
        return rows.isEmpty()?null:rows.get(0);
    }
    @PostMapping("/vicinity")
    Map<String,String> verify(@AuthenticationPrincipal Jwt jwt,@RequestBody ObjectNode b){
        String p=required(b,"place",32),spot=str(b,"spot",32);
        var s=site(p,spot);
        if(s==null)return Map.of("reason","该点位缺少可靠坐标，请选择其他点位");
        long t=number(b,"taken"),now=System.currentTimeMillis();
        if(t>now+5000||now-t>60000)return Map.of("reason","定位结果过旧或设备时钟不准，请重新定位");
        for(String k:List.of("lat","lng","accuracy"))require(b.path(k).isNumber());
        double x=b.path("lat").asDouble(), y=b.path("lng").asDouble(),a=b.path("accuracy").asDouble();
        require(Math.abs(x)<=90&&Math.abs(y)<=180&&a>0);
        if(a>Math.min(100,s.radius/2.0))return Map.of("reason","精度不足，请到开阔处重试");
        double h=Math.pow(Math.sin(Math.toRadians(x-s.lat)/2),2)+Math.cos(Math.toRadians(x))*Math.cos(Math.toRadians(s.lat))*Math.pow(Math.sin(Math.toRadians(y-s.lng)/2),2);
        double distance=12742000*Math.asin(Math.sqrt(Math.min(1,h)));
        if(distance-a>s.radius)return Map.of("reason","当前位置在范围外，可改写普通评论");
        if(distance+a>s.radius)return Map.of("reason","误差覆盖边界，请重新定位");
        String token=id(),actor=jwt.getSubject();
        proofs.values().removeIf(v->now-v.taken>LIFE||v.actor.equals(actor));
        proofs.put(token,new Proof(actor,p,spot,t,s.toString()));
        return Map.of("proof",token);
    }
    void check(String u,String p,String spot,ObjectNode b){
        String token=b.path("proof").asText("");
        var v=proofs.get(token);
        access(v!=null&&v.actor.equals(u)&&v.place.equals(p)&&v.spot.equals(spot)
            &&System.currentTimeMillis()-v.taken<=LIFE&&v.site.equals(String.valueOf(site(p,spot)))&&proofs.remove(token,v));
    }
}
