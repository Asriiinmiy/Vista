package cn.vista;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.SocketTimeoutException;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class AmapRoutesTest {
    private static final ObjectMapper JSON=new ObjectMapper();
    private final List<String> calls=new ArrayList<>();
    private final JdbcTemplate db=new JdbcTemplate() {
        @Override public List<Map<String,Object>> queryForList(String sql,Object... ids) {
            assertTrue(sql.contains("$.sample"));
            var locations=new ArrayList<Map<String,Object>>();
            for (var id:ids) {
                if (id.equals("hz-bridge")) locations.add(Map.of("id",id,"city","杭州","lng",120.1425,"lat",30.2604));
                if (id.equals("hz-moon")) locations.add(Map.of("id",id,"city","杭州","lng",120.1342,"lat",30.2556));
                if (id.equals("bj")) locations.add(Map.of("id",id,"city","北京","lng",116.4,"lat",39.9));
            }
            return locations;
        }
    };
    private AmapRoutes fixture(String data) {
        return new AmapRoutes(db,path->{
            calls.add(path);
            return JSON.readTree(path.startsWith("/v3/assistant/") ?
                """
                {"status":"1","locations":"120.146,30.258;120.138,30.253"}
                """ : data);
        });
    }
    private JsonNode routes(String mode,String data) {
        return JSON.valueToTree(fixture(data).routes("hz-bridge","hz-moon",mode).get("routes"));
    }

    @Test void missingKeyDisablesBothPublicEndpoints() throws Exception {
        var mvc=MockMvcBuilders.standaloneSetup(new AmapRoutes(null,JSON," ")).build();
        mvc.perform(get("/api/v1/transport/amap/status")).andExpect(status().isOk())
            .andExpect(jsonPath("$.available").value(false));
        mvc.perform(get("/api/v1/transport/amap").param("from","hz-bridge").param("to","hz-moon").param("mode","驾车"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.available").value(false));
    }
    @Test void rejectUnknownModesPlacesAndUserCoordinatesBeforeNetwork() {
        var api=fixture("");
        for(String[] args:List.of(new String[]{"hz-bridge","hz-moon","公交"},new String[]{"120,30","hz-moon","地铁"},
            new String[]{"hz-bridge","sample","步行"}, new String[]{"hz-bridge","hz-bridge","驾车"})) {
            var ex=assertThrows(ResponseStatusException.class,()->api.routes(args[0],args[1],args[2]));
            assertEquals(HttpStatus.BAD_REQUEST,ex.getStatusCode());
        }
        assertEquals(List.of(),api.routes("hz-bridge","bj","地铁").get("routes"));
        assertTrue(calls.isEmpty());
    }
    private static final String STREET="""
        {"status":"1","route":{"taxi_cost":"21.5","paths":[
          {"distance":"1234","cost":{"duration":"121","tolls":"0"},"steps":[
            {"instruction":"向前直行","polyline":"120.145,30.258;120.144,30.256"},
            {"instruction":"右转","polyline":"120.144,30.256;120.139,30.254"}]},
          {"distance":"5","cost":{"duration":"60"},"steps":[]}]}}
        """;

    @Test void conversionGeometryTimingAndPrices() {
        var results=routes("驾车",STREET);
        assertEquals(1,results.size());
        var route=results.get(0);
        assertEquals(1234,route.path("meters").intValue());
        assertEquals(3,route.path("minutes").intValue());
        assertEquals(21.5,route.path("taxiFare").doubleValue());
        assertEquals(0.0,route.get("tolls").doubleValue());
        assertFalse(route.has("fare"));
        assertEquals("[[120.145,30.258],[120.144,30.256],[120.139,30.254]]",route.path("points").toString());
        assertFalse(route.has("sections"));
        assertEquals("右转",route.path("details").get(1).asText());
        assertEquals("/v3/assistant/coordinate/convert?coordsys=gps&locations=120.142500,30.260400%7C120.134200,30.255600",calls.get(0));
        assertEquals("/v5/direction/driving?origin=120.146000,30.258000&destination=120.138000,30.253000&show_fields=cost,polyline",calls.get(1));
    }

    @Test void noFabricatedFaresOrStraightLines() {
        for (var mode:List.of("步行","骑行")) {
            var route=routes(mode,STREET).get(0);
            assertFalse(route.has("taxiFare") || route.has("tolls") || route.has("fare"));
            assertTrue(calls.get(calls.size()-1).contains(mode.equals("步行")?"/walking?":"/bicycling?"));
        }
        assertTrue(routes("驾车",STREET.replace("polyline","missing")).isEmpty());
        assertTrue(routes("驾车","{\"status\":\"0\",\"infocode\":\"20801\"}").isEmpty());
        assertFalse(routes("驾车",STREET.replace("\"21.5\"","[]")).get(0).has("taxiFare"));
    }

    private static final String SUBWAY="""
            {"status":"1","route":{"distance":"99999","transits":[
              {"cost":"2","distance":"1300","duration":"120","segments":[{"bus":{"buslines":[
                {"type":"普通公交线路","name":"12路(起点--地铁口)","polyline":"120.146,30.258;120.138,30.253"}]}}]},
              {"cost":"4","duration":"1010","segments":[
                {"walking":{"distance":"120","duration":"61","steps":[{"polyline":"120.146,30.258;120.145,30.257"}]},
                 "bus":{"buslines":[{"type":"地铁线路","name":"1号线","departure_stop":{"name":"甲"},
                    "arrival_stop":{"name":"乙"},"distance":"1200","duration":"240","polyline":"120.145,30.257;120.14,30.256"}]}},
                {"bus":{"buslines":[{"type":"地铁线路","name":"2号线","departure_stop":{"name":"乙"},
                    "arrival_stop":{"name":"丙"},"distance":"1000","polyline":"120.14,30.256;120.138,30.253"}]}}]}]}}
            """;
    @Test void actualMetroOnlyPreservesTransfersAndIncludesWalk() {
        var results=routes("地铁",SUBWAY);
        assertEquals(1,results.size());
        var route=results.get(0);
        assertTrue(calls.get(1).startsWith("/v3/direction/transit/integrated?"));
        assertEquals(2320,route.path("meters").intValue());
        assertEquals(17,route.path("minutes").intValue());
        assertEquals(4,route.path("fare").intValue());
        assertEquals("步行 120 米 · 约 2 分钟",route.path("details").get(0).asText());
        assertEquals("乘坐1号线 · 甲 → 乙 · 约 4 分钟",route.path("details").get(1).asText());
        assertEquals("换乘2号线 · 乙 → 丙",route.path("details").get(2).asText());
        assertEquals(4,route.path("points").size());
        assertFalse(route.has("sections"));
    }

    @Test void noLineAcrossMetroTransferGap() {
        var route=routes("地铁",SUBWAY.replace("120.14,30.256;120.138","120.141,30.255;120.138")
            .replace("\"distance\":\"1000\"","\"distance\":\"1000\",\"duration\":\"301\"")).get(0);
        assertTrue(route.get("points").isEmpty());
        assertEquals("[[[120.146,30.258],[120.145,30.257],[120.14,30.256]],[[120.141,30.255],[120.138,30.253]]]",
            route.path("sections").toString());
        assertEquals("换乘2号线 · 乙 → 丙 · 约 6 分钟",route.path("details").get(2).asText());
        assertEquals(17,route.path("minutes").intValue());
    }

    @Test void walkStepDurationsOnlySummedWhenComplete() {
        var steps=SUBWAY.replace("\"duration\":\"61\",","")
            .replace("{\"polyline\":\"120.146,30.258;120.145,30.257\"}",
                """
                {"duration":"10","polyline":"120.146,30.258;120.1455,30.2575"},
                {"duration":"45","polyline":"120.1455,30.2575;120.145,30.257"}
                """);
        assertEquals("步行 120 米 · 约 1 分钟",routes("地铁",steps).get(0).path("details").get(0).asText());
        assertEquals("步行 120 米",routes("地铁",steps.replace("\"duration\":\"45\",",""))
            .get(0).path("details").get(0).asText());
    }

    @Test void timeoutsQuotasAndRedactedFailures() {
        var timeout=new AmapRoutes(db,path->{ throw new SocketTimeoutException(); });
        var failure=new AmapRoutes(db,path->{ throw new IOException("sensitive upstream URL"); });
        var quota=fixture("{\"status\":\"0\",\"infocode\":\"10021\"}");
        for (var api:List.of(timeout,failure,quota)) {
            var error=assertThrows(ResponseStatusException.class,()->api.routes("hz-bridge","hz-moon","步行"));
            assertEquals(api==timeout?HttpStatus.GATEWAY_TIMEOUT:api==quota?HttpStatus.TOO_MANY_REQUESTS:
                HttpStatus.BAD_GATEWAY,error.getStatusCode());
            assertFalse(error.toString().contains("sensitive"));
            assertNull(error.getCause());
        }
    }
}
