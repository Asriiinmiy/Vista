package cn.vista;

import static cn.vista.TravelData.*;
import java.io.*;
import javax.imageio.ImageIO;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/me/media")
class MediaController {
    private final TravelData data;
    MediaController(TravelData data) { this.data = data; }

    // Clients normalise orientation and WebP/PNG to JPEG. Decode and encode again to discard metadata.
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    Map<String,String> upload(@AuthenticationPrincipal Jwt jwt, @RequestParam boolean personal,
                              @RequestParam MultipartFile file) {
        String user = jwt.getSubject(), id = id();
        try (var input = ImageIO.createImageInputStream(file.getInputStream());
             var output = new ByteArrayOutputStream()) {
            var reader = ImageIO.getImageReadersByFormatName("jpeg").next();
            try {
                reader.setInput(input,true,true);
                require(reader.getWidth(0) <= 4096 && reader.getHeight(0) <= 4096);
                var image = reader.read(0);
                require(image.getColorModel().getNumComponents() == 3 && ImageIO.write(image,"jpeg",output));
                require(output.size() <= 10485760);
            } finally { reader.dispose(); }
            data.db.update("INSERT INTO media(id,owner_id,private_photo,photo) VALUES(?,?,?,?)",
                id,user,personal,output.toByteArray());
            return Map.of("ref",(personal ? "private:"+user+":" : "media:")+id);
        } catch (IOException e) { throw new ResponseStatusException(HttpStatus.BAD_REQUEST); }
    }

    // Keep new uploads for two days. Never collect a reference from drafts, trash, covers or shared spaces.
    static final String UNUSED="""
        m.owner_id=? AND m.created_at<DATE_SUB(CURRENT_TIMESTAMP,INTERVAL 48 HOUR)
        AND NOT EXISTS (SELECT 1 FROM personal_document p WHERE p.owner_id=m.owner_id
            AND LOCATE(m.id, CAST(p.content AS CHAR))>0)
        AND NOT EXISTS (SELECT 1 FROM published_photo p WHERE p.media_id=m.id)
        AND NOT EXISTS (SELECT 1 FROM team_record t WHERE t.photo_id=m.id)
        AND NOT EXISTS (SELECT 1 FROM destination_mark r WHERE r.photo_id=m.id)
        """;

    @GetMapping("/unused")
    Map<String,Object> unused(@AuthenticationPrincipal Jwt jwt){
        return data.db.queryForMap("SELECT COUNT(*) total,COALESCE(SUM(OCTET_LENGTH(photo)),0) bytes FROM media m WHERE "+UNUSED,jwt.getSubject());
    }

    @DeleteMapping("/unused")
    @org.springframework.transaction.annotation.Transactional
    public Map<String,Integer> collect(@AuthenticationPrincipal Jwt jwt){
        String u=jwt.getSubject();
        data.db.queryForList("SELECT revision FROM personal_document WHERE owner_id=? FOR UPDATE",Integer.class,u);
        return Map.of("removed",data.db.update("DELETE m FROM media m WHERE "+UNUSED,u));
    }

    @GetMapping(value="/{id}",produces=MediaType.IMAGE_JPEG_VALUE)
    ResponseEntity<byte[]> read(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        var photos = data.db.queryForList("""
            SELECT photo FROM media m WHERE m.id=? AND (m.owner_id=? OR
             (NOT m.private_photo AND EXISTS(SELECT 1 FROM destination_mark dm WHERE dm.photo_id=m.id)) OR
             (NOT m.private_photo AND EXISTS(SELECT 1 FROM team_record t JOIN membership g ON g.team=t.team
              WHERE g.actor=? AND t.photo_id=m.id)) OR
             (NOT m.private_photo AND EXISTS(SELECT 1 FROM published_photo f JOIN publication p
             ON p.id=f.publication_id WHERE f.media_id=m.id AND
            """+ExploreController.VISIBLE+")))",byte[].class,key(id),jwt.getSubject(),jwt.getSubject(),jwt.getSubject(),jwt.getSubject());
        if (photos.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(photos.get(0));
    }
}
