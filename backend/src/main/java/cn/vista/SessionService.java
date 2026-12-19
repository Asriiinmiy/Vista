package cn.vista;

import java.time.Instant;
import java.util.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
class SessionService {
    private final TravelData data;
    private final JwtEncoder encoder;
    private final HttpServletRequest request;
    private final SecureRandom random = new SecureRandom();

    SessionService(TravelData data, JwtEncoder encoder, HttpServletRequest request) {
        this.data=data; this.encoder=encoder; this.request=request;
    }

    private String device() {
        String agent=Objects.toString(request.getHeader("User-Agent"),"");
        String os=agent.contains("Android")?"Android":agent.contains("iPhone")?"iPhone":
            agent.contains("iPad")?"iPad":agent.contains("Windows")?"Windows":
            agent.contains("Macintosh")?"macOS":agent.contains("Linux")?"Linux":"未知设备";
        String browser=agent.contains("Edg/")?"Edge":agent.contains("Firefox/")?"Firefox":
            agent.contains("Chrome/")?"Chrome":agent.contains("Safari/")?"Safari":"其他客户端";
        return os+" · "+browser;
    }

    void check(String actor) {
        if(data.exists("SELECT 1 FROM account_state WHERE actor=? AND (suspended OR closed IS NOT NULL)",actor))
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        if(data.db.queryForObject("SELECT COUNT(*) FROM failed_login WHERE actor=? AND attempted>?",Integer.class,
            actor,System.currentTimeMillis()-300000)>=8) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
    }

    void failure(String actor) {
        data.db.update("INSERT INTO failed_login(actor,device,attempted) VALUES(?,?,?)",actor,device(),System.currentTimeMillis());
    }

    String start(String actor) {
        var now=Instant.now();
        String id=TravelData.id();
        data.db.update("INSERT INTO login_session(id,actor,device,started,expires) VALUES(?,?,?,?,?)",
            id,actor,device(),now.toEpochMilli(),now.plusSeconds(7200).toEpochMilli());
        return token(actor,id,now,now.plusSeconds(7200));
    }

    private String token(String actor,String id,Instant now,Instant expires) {
        var claims=JwtClaimsSet.builder().subject(actor).issuer(SecurityConfig.ISSUER)
            .issuedAt(now).expiresAt(expires).id(id).build();
        return encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(),claims)).getTokenValue();
    }

    String renew(Jwt user) {
        var now=Instant.now();
        var limit=data.db.queryForObject("SELECT started FROM login_session WHERE id=? AND actor=?",
            Long.class,user.getId(),user.getSubject())+604800000L;
        var expires=Instant.ofEpochMilli(Math.min(limit,now.plusSeconds(7200).toEpochMilli()));
        if(!expires.isAfter(now) || data.db.update("""
            UPDATE login_session SET expires=GREATEST(expires,?) WHERE id=? AND actor=? AND revoked IS NULL AND expires>?
            """,expires.toEpochMilli(),user.getId(),user.getSubject(),now.toEpochMilli())!=1)
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        return token(user.getSubject(),user.getId(),now,expires);
    }

    void revoke(String actor,String id) {
        data.db.update("UPDATE login_session SET revoked=? WHERE actor=? AND revoked IS NULL AND (? IS NULL OR id=?)",
            System.currentTimeMillis(),actor,id,id);
    }

    static String digest(String key) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(key.strip().toUpperCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8)));
        } catch(NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }
    String issue(String actor) {
        byte[] secret=new byte[20]; random.nextBytes(secret);
        String code=HexFormat.of().withUpperCase().formatHex(secret).replaceAll("(.{8})(?!$)","$1-");
        String hash=digest(code);
        long now=System.currentTimeMillis();
        data.db.update("INSERT INTO recovery_key VALUES(?,?,?) ON DUPLICATE KEY UPDATE digest=?,issued=?",actor,hash,now,hash,now);
        return code;
    }
}
