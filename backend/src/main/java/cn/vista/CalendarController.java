package cn.vista;

import static cn.vista.TravelData.*;
import java.security.SecureRandom;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.nio.charset.StandardCharsets;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.http.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1")
class CalendarController {
    final TravelData d;
    CalendarController(TravelData d){this.d=d;}
    private static final DateTimeFormatter utc=DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'").withZone(ZoneOffset.UTC);
    private static String time(long ms){return utc.format(Instant.ofEpochMilli(ms));}

    @PostMapping("/me/trips/{id}/calendar")
    @Transactional
    public Map<String,Object> create(@AuthenticationPrincipal Jwt jwt,@PathVariable String id,@RequestParam boolean alarms){
        String actor=jwt.getSubject();
        access(d.exists("SELECT id FROM trip WHERE id=? AND owner_id=?",key(id),actor));
        byte[] data=new byte[32];new SecureRandom().nextBytes(data);
        String token=HexFormat.of().formatHex(data);
        long expires=System.currentTimeMillis()+90L*86400000;
        d.db.update("""
            INSERT INTO calendar_subscription VALUES(?,?,?,?,?)
            ON DUPLICATE KEY UPDATE digest=VALUES(digest),expires=VALUES(expires),alarms=VALUES(alarms)
            """,id,actor,SessionService.digest(token),expires,alarms);
        return Map.of("token",token,"expires",expires);
    }
    @DeleteMapping("/me/trips/{id}/calendar")
    void cancel(@AuthenticationPrincipal Jwt jwt,@PathVariable String id){
        d.db.update("DELETE FROM calendar_subscription WHERE trip_id=? AND actor=?",key(id),jwt.getSubject());
    }

    // Subscription clients cannot supply a bearer header. Only a high-entropy revocable capability grants access.
    @GetMapping(value="/calendar/{token}.ics",produces="text/calendar;charset=UTF-8")
    @Transactional(readOnly=true)
    public ResponseEntity<String> feed(@PathVariable String token){
        if(!token.matches("[a-f0-9]{64}"))throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var links=d.db.queryForList("""
            SELECT t.id,t.content,t.owner_id,c.alarms FROM calendar_subscription c
            JOIN trip t ON t.id=c.trip_id AND t.owner_id=c.actor
            LEFT JOIN account_state s ON s.actor=c.actor
            WHERE c.digest=? AND c.expires>? AND s.closed IS NULL AND NOT COALESCE(s.suspended,FALSE)
            """,SessionService.digest(token),System.currentTimeMillis());
        if(links.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var link=links.get(0);
        var t=d.parse(link.get("content").toString());
        String id=link.get("id").toString();
        var rows=new ArrayList<>(List.of("BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Vista//Private Schedule//ZH","CALSCALE:GREGORIAN"));
        String now=time(System.currentTimeMillis());
        for(var i:t.path("items")){
            if("已取消".equals(i.path("status").asText()))continue;
            String item=i.path("id").asText();
            rows.add("BEGIN:VEVENT");
            rows.add("UID:"+id+"-"+item+"@vista.local");
            rows.add("DTSTAMP:"+now);
            rows.add("SEQUENCE:"+t.path("version").asInt());
            // Use only fixed categories and catalog names. Omit any user-entered name, ticket number or address.
            String label=i.path("kind").asText();
            if(i.hasNonNull("place")&&!i.path("place").asText().isBlank()&&label.equals("景点"))
                label=d.db.queryForObject("SELECT name FROM place WHERE id=?",String.class,i.path("place").asText());
            rows.add("SUMMARY:"+label.replace("\\","\\\\").replaceAll("[\\p{Cntrl}]"," ").replace(";","\\;").replace(",","\\,"));
            if(i.hasNonNull("start")){
                long start=i.path("start").asLong();
                rows.add("DTSTART:"+time(start));rows.add("DTEND:"+time(i.path("end").asLong(start+3600000)));
                if(Boolean.TRUE.equals(link.get("alarms"))){
                    var alarms=d.db.queryForList("""
                        SELECT DISTINCT due_at FROM reminder_task WHERE actor=? AND trip_id=? AND url=? AND NOT delivered ORDER BY due_at
                        """,Long.class,link.get("owner_id"),id,"/trips/"+id+"?item="+item);
                    for(long alarm:alarms)rows.addAll(List.of("BEGIN:VALARM","ACTION:DISPLAY","DESCRIPTION:Vista","TRIGGER;VALUE=DATE-TIME:"+time(alarm),"END:VALARM"));
                }
            }else{
                var day=LocalDate.parse(i.path("date").asText());
                rows.add("DTSTART;VALUE=DATE:"+day.format(DateTimeFormatter.BASIC_ISO_DATE));
                rows.add("DTEND;VALUE=DATE:"+day.plusDays(1).format(DateTimeFormatter.BASIC_ISO_DATE));
            }
            rows.add("END:VEVENT");
        }
        rows.add("END:VCALENDAR");
        var result=new StringBuilder();
        for(var row:rows){
            int width=0;
            for(int cp:row.codePoints().toArray()){
                int count=Character.toString(cp).getBytes(StandardCharsets.UTF_8).length;
                if(width+count>75){result.append("\r\n ");width=1;}
                result.appendCodePoint(cp);width+=count;
            }
            result.append("\r\n");
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(result.toString());
    }
}
