package cn.vista;

import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@Mapper
interface PlaceMapper {
    record Place(String id, String name, String city, String theme, String photo, String title, String guide) {}
    record Spot(String id, String name, String placeId, Double lat, Double lng) {}

    @Select("SELECT id,name,city,theme,photo,title,guide FROM place ORDER BY sort_order")
    List<Place> places();
    @Select("SELECT s.id,s.name,s.place_id,v.lat,v.lng FROM spot s LEFT JOIN vicinity v ON v.place_id=s.place_id AND v.point=s.id ORDER BY s.id")
    List<Spot> spots();
}

@RestController
class PlaceController {
    private final PlaceMapper mapper;
    final TravelData d;
    PlaceController(PlaceMapper mapper,TravelData d) { this.mapper = mapper; this.d=d; }
    record Point(String id, String name, Double lat, Double lng) {}
    record Destination(String id, String name, String city, String theme,
                       String photo, String title, List<Point> spots,com.fasterxml.jackson.databind.JsonNode guide) {}
    @GetMapping("/api/v1/places")
    List<Destination> places() {
        var spots = mapper.spots();
        return mapper.places().stream().map(p -> new Destination(p.id(), p.name(), p.city(),
            p.theme(), p.photo(), p.title(), spots.stream().filter(s -> p.id().equals(s.placeId()))
                .map(s -> new Point(s.id(), s.name(),s.lat(),s.lng())).toList(),d.parse(p.guide()))).toList();
    }
}
