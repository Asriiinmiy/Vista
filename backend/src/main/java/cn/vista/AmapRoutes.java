package cn.vista;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.Semaphore;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/transport/amap")
class AmapRoutes {
    private static final Map<String,String> MODES = Map.of("驾车","driving","步行","walking",
        "骑行","bicycling","地铁","transit/integrated");
    private final JdbcTemplate db;
    private final Fetch fetch;
    private final Semaphore slots = new Semaphore(6);
    private final Deque<Long> requests = new ArrayDeque<>();

    interface Fetch { JsonNode get(String path) throws IOException; }
    record Place(String city, Point point) {}
    record Point(double lng, double lat) {
        Point {
            if (!(Math.abs(lng)<=180 && Math.abs(lat)<=90)) throw new IllegalArgumentException();
        }
        static Point parse(String input) {
            var pair = input.split(",",-1);
            if (pair.length!=2) throw new IllegalArgumentException();
            return new Point(Double.parseDouble(pair[0]),Double.parseDouble(pair[1]));
        }
        String coords() { return String.format(Locale.ROOT,"%.6f,%.6f",lng,lat); }
    }
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Route(int meters, int minutes, List<double[]> points, List<List<double[]>> sections,
                 Double fare, Double taxiFare, Double tolls, List<String> details) {}

    @Autowired
    AmapRoutes(JdbcTemplate db, ObjectMapper mapper, @Value("${VISTA_AMAP_WEB_KEY:}") String key) {
        this(db, key.isBlank() ? null : path -> request(mapper,path,key.strip()));
    }
    AmapRoutes(JdbcTemplate db, Fetch fetch) { this.db=db; this.fetch=fetch; }

    @GetMapping("/status")
    Map<String,Boolean> status() { return Map.of("available",fetch!=null); }

    @GetMapping
    Map<String,?> routes(@RequestParam String from, @RequestParam String to, @RequestParam String mode) {
        if (fetch==null) return status();
        TravelData.require(MODES.containsKey(mode) && !from.equals(to)
            && from.matches("[a-zA-Z0-9_-]{1,32}") && to.matches("[a-zA-Z0-9_-]{1,32}"));
        reserve();
        try {
            // Never accept user-provided coordinates, private trip data or sample destinations.
            Map<String,Place> places = new HashMap<>();
            for (var row : db.queryForList("""
                SELECT id,city,guide->>'$.lng' AS lng,guide->>'$.lat' AS lat FROM place
                WHERE id IN (?,?) AND COALESCE(guide->>'$.sample','false')='false'
                AND guide->>'$.lat' IS NOT NULL AND guide->>'$.lng' IS NOT NULL
                """,from,to)) {
                places.put((String)row.get("id"),new Place((String)row.get("city"),
                    Point.parse(row.get("lng")+","+row.get("lat"))));
            }
            var a=places.get(from);
            var b=places.get(to);
            TravelData.require(a!=null && b!=null);
            boolean metro=mode.equals("地铁");
            if (a.point.equals(b.point) || (metro && !a.city.equals(b.city))) return Map.of("routes",List.of());

            var converted = get("/v3/assistant/coordinate/convert?coordsys=gps&locations="+a.point.coords()
                +"%7C"+b.point.coords()).path("locations").asText().split(";");
            if (converted.length!=2) throw new IOException();
            var start=Point.parse(converted[0]);
            var end=Point.parse(converted[1]);
            String options=metro ? "&city="+encode(a.city)+"&strategy=0&extensions=all" : "&show_fields=cost,polyline";
            var response=get((metro?"/v3":"/v5")+"/direction/"+MODES.get(mode)
                +"?origin="+start.coords()+"&destination="+end.coords()+options);
            var data=response.path("route");
            var results=new ArrayList<Route>();
            for (var path : data.path(metro?"transits":"paths")) {
                var line=new Line();
                if (metro ? !line.subway(path) : !line.steps(path,true)) continue;
                var cost=path.path("cost");
                int meters=path.path("distance").asInt(line.distance);
                int seconds=(metro?path:cost).path("duration").asInt();
                if (meters<=0 || seconds<=0 || line.sections.isEmpty()) continue;
                boolean driving=mode.equals("驾车");
                boolean continuous=line.sections.size()==1;
                results.add(new Route(meters,minutes(seconds),
                    continuous?line.sections.get(0):List.of(),continuous?null:line.sections,
                    metro?money(cost):null,driving?money(data.path("taxi_cost")):null,
                    driving?money(cost.path("tolls")):null,line.details));
                if (results.size()==3) break;
            }
            return Map.of("routes",results);
        } catch (SocketTimeoutException e) {
            throw new ResponseStatusException(HttpStatus.GATEWAY_TIMEOUT);
        } catch (IOException | IllegalArgumentException e) {
            // Never propagate upstream exceptions. Their messages may contain the key.
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY);
        } finally { slots.release(); }
    }

    private static Double money(JsonNode value) {
        double n=value.asDouble(-1);
        return n>=0 && Double.isFinite(n) ? n : null;
    }

    private static int minutes(int seconds) { return (int)Math.ceil(seconds/60d); }

    private static class Line {
        final List<List<double[]>> sections=new ArrayList<>();
        final List<String> details=new ArrayList<>();
        int distance;

        boolean polyline(JsonNode part) {
            String encoded=part.path("polyline").asText("");
            if (encoded.isBlank()) return false;
            List<double[]> fragment=new ArrayList<>();
            for (String pair : encoded.split(";")) {
                var p=Point.parse(pair);
                double[] point={p.lng,p.lat};
                if (fragment.isEmpty() || !Arrays.equals(fragment.get(fragment.size()-1),point))
                    fragment.add(point);
            }
            if (fragment.size()<2) return false;
            // Only merge exact shared endpoints. Station entrances, platforms and POIs can be apart.
            var last=sections.isEmpty()?null:sections.get(sections.size()-1);
            if (last!=null && Arrays.equals(last.get(last.size()-1),fragment.get(0)))
                last.addAll(fragment.subList(1,fragment.size()));
            else sections.add(fragment);
            return true;
        }
        boolean steps(JsonNode path,boolean instructions) {
            for (var step : path.path("steps")) {
                if (!polyline(step)) return false;
                String text=step.path("instruction").asText("");
                if (instructions && !text.isBlank()) details.add(text);
            }
            return true;
        }
        boolean subway(JsonNode path) {
            int rides=0;
            boolean complete=true;
            for (var segment : path.path("segments")) {
                if (!segment.path("railway").isEmpty() || !segment.path("taxi").isEmpty()) return false;
                var walk=segment.path("walking");
                if (!walk.isEmpty()) {
                    int meters=walk.path("distance").asInt(-1);
                    if (meters<0) complete=false;
                    if (meters>0) {
                        if (walk.path("steps").isEmpty() || !steps(walk,false)) return false;
                        details.add("步行 "+meters+" 米"+duration(walk));
                        distance+=meters;
                    }
                }
                // Each buslines array contains alternatives for one leg, not consecutive legs.
                var line=segment.path("bus").path("buslines").path(0);
                if (line.isMissingNode()) continue;
                String type=line.path("type").asText("");
                String name=line.path("name").asText("");
                if (!(type.isBlank()?name:type).startsWith("地铁") || !polyline(line)) return false;
                String from=line.path("departure_stop").path("name").asText("");
                String to=line.path("arrival_stop").path("name").asText("");
                if (name.isBlank() || from.isBlank() || to.isBlank()) return false;
                details.add((rides++==0?"乘坐":"换乘")+name+" · "+from+" → "+to+duration(line));
                int meters=line.path("distance").asInt();
                if (meters<=0) complete=false;
                distance+=meters;
            }
            if (!complete) distance=0;
            return rides>0;
        }
        String duration(JsonNode leg) {
            int seconds=leg.path("duration").asInt();
            if (seconds<=0) {
                seconds=0;
                for (var step:leg.path("steps")) {
                    int part=step.path("duration").asInt(-1);
                    if (part<0) return "";
                    seconds+=part;
                }
            }
            return seconds>0?" · 约 "+minutes(seconds)+" 分钟":"";
        }
    }

    private synchronized void reserve() {
        long now=System.nanoTime();
        while (!requests.isEmpty() && now-requests.peekFirst()>=1_000_000_000L) requests.removeFirst();
        if (requests.size()>=6 || !slots.tryAcquire()) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        requests.addLast(now);
    }
    private JsonNode get(String path) throws IOException {
        var result=fetch.get(path);
        if (result!=null && "1".equals(result.path("status").asText())) return result;
        return switch (result==null?0:result.path("infocode").asInt()) {
            case 20800,20801,20802,20803 -> result;
            case 10003,10004,10010,10014,10015,10019,10020,10021,10029,10044,10045 ->
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
            default -> throw new IOException();
        };
    }
    private static String encode(String value) { return URLEncoder.encode(value,StandardCharsets.UTF_8); }
    private static JsonNode request(ObjectMapper mapper,String path,String key) throws IOException {
        var url=URI.create("https://restapi.amap.com"+path+"&key="+encode(key)).toURL();
        var connection=(HttpURLConnection)url.openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(2500);
        connection.setReadTimeout(5500);
        try {
            int status=connection.getResponseCode();
            if (status==429) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
            if (status!=200) throw new IOException();
            try (var body=connection.getInputStream()) {
                var bytes=body.readNBytes(4_000_001);
                if (bytes.length>4_000_000) throw new IOException();
                return mapper.readTree(bytes);
            }
        } finally { connection.disconnect(); }
    }
}
