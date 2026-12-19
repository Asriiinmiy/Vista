package cn.vista;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.time.*;
import java.util.*;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@Component
class TravelData {
    final JdbcTemplate db;
    final ObjectMapper mapper;
    final org.springframework.context.ApplicationEventPublisher publisher;
    TravelData(JdbcTemplate db, ObjectMapper mapper, org.springframework.context.ApplicationEventPublisher publisher) {
        this.db=db; this.mapper=mapper; this.publisher=publisher;
    }
    void ping(String user) {publisher.publishEvent(new LiveUpdates.Changed(user));}
    boolean contact(String from,String to){
        return !from.equals(to) && exists("SELECT id FROM account WHERE id=?",to) &&
            !exists("SELECT actor FROM account_state WHERE actor IN (?,?) AND (closed IS NOT NULL OR suspended)",from,to) &&
            !exists("""
                SELECT owner_id FROM personal_document WHERE kind='settings' AND
                ((owner_id=? AND JSON_CONTAINS(content,JSON_QUOTE(?),'$.blocked')) OR
                 (owner_id=? AND JSON_CONTAINS(content,JSON_QUOTE(?),'$.blocked')))
                """,from,to,to,from);
    }

    static void require(boolean valid) {
        if (!valid) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    }
    static void access(boolean allowed) {
        if (!allowed) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    }
    static void conflict(boolean ok) {
        if (!ok) throw new ResponseStatusException(HttpStatus.CONFLICT);
    }
    static String id() { return UUID.randomUUID().toString(); }
    static String key(String value) {
        require(value != null && value.matches("[a-f0-9]{8}-?[a-f0-9]{4}-?[a-f0-9]{4}-?[a-f0-9]{4}-?[a-f0-9]{12}"));
        return value;
    }
    static String str(JsonNode obj, String name, int max) {
        var n = obj.path(name);
        require(n.isTextual() && n.textValue().length() <= max);
        return n.textValue();
    }
    static String required(JsonNode obj, String name, int max) {
        String v = str(obj,name,max);
        require(!v.isBlank());
        return v;
    }
    static long number(JsonNode obj, String name) {
        var n = obj.path(name);
        require(n.isIntegralNumber() && n.canConvertToLong() && n.longValue() >= 0 && n.longValue() < 9007199254740991L);
        return n.longValue();
    }
    static ArrayNode array(JsonNode obj, String name, int max) {
        var n = obj.path(name);
        require(n.isArray() && n.size() <= max);
        return (ArrayNode)n;
    }
    static ObjectNode only(JsonNode obj, String names) {
        require(obj.isObject());
        return ((ObjectNode)obj).deepCopy().retain(names.split(" "));
    }
    static LocalDate today() { return LocalDate.now(ZoneId.of("Asia/Shanghai")); }
    ObjectNode parse(String data) {
        try { return (ObjectNode)mapper.readTree(data); }
        catch (Exception e) { throw new IllegalStateException("Invalid stored document"); }
    }
    boolean exists(String sql, Object... args) {
        return Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS (" + sql + ")", Boolean.class, args));
    }
    void place(String id) { require(exists("SELECT id FROM place WHERE BINARY id=?", id)); }
    void notifyUser(String u, String text, String url) {
        db.update("INSERT INTO inbox(id,recipient,sent,content,url) VALUES(?,?,?,?,?)",id(),u,System.currentTimeMillis(),text,url);
        ping(u);
    }
    boolean canRead(String user, String trip) {
        return exists("SELECT id FROM trip WHERE id=? AND owner_id=?",trip,user) ||
            exists("SELECT actor FROM trip_guest WHERE trip_id=? AND actor=? AND state='accepted'",trip,user) ||
            exists("SELECT r.id FROM recruitment r JOIN membership m ON m.team=r.id WHERE r.trip_id=? AND m.actor=?",trip,user);
    }
    void photo(String u, String ref, boolean privatePhoto) {
        if (!privatePhoto && ref.matches("[a-zA-Z0-9_-]{1,64}")) return;
        String prefix = privatePhoto ? "private:"+u+":" : "media:";
        require(ref.startsWith(prefix));
        access(exists("SELECT id FROM media WHERE id=? AND owner_id=? AND private_photo=?",
            key(ref.substring(prefix.length())),u,privatePhoto));
    }
}

@RestControllerAdvice
class TravelErrors {
    @ExceptionHandler({DateTimeException.class, IllegalArgumentException.class})
    ResponseEntity<Void> badInput() { return ResponseEntity.badRequest().build(); }
    @ExceptionHandler(DuplicateKeyException.class)
    ResponseEntity<Void> duplicate() { return ResponseEntity.status(409).build(); }
}
