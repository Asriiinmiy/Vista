package cn.vista;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import jakarta.servlet.DispatcherType;
import java.util.Base64;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.oauth2.core.*;
import org.springframework.security.web.SecurityFilterChain;

@Configuration
class SecurityConfig {
    static final String ISSUER = "vista-api";

    @Bean SecretKey key(@Value("${vista.jwt-key}") String value) {
        byte[] bytes = Base64.getDecoder().decode(value);
        if (bytes.length < 32) throw new IllegalStateException("Configure a 256-bit VISTA_JWT_KEY");
        return new SecretKeySpec(bytes, "HmacSHA256");
    }

    @Bean JwtDecoder decoder(SecretKey key,TravelData data) {
        var decoder = NimbusJwtDecoder.withSecretKey(key).macAlgorithm(MacAlgorithm.HS256).build();
        OAuth2TokenValidator<Jwt> session = jwt -> {
            boolean active = jwt.getId()!=null && data.exists("""
                SELECT 1 FROM login_session s LEFT JOIN account_state a ON a.actor=s.actor
                WHERE s.id=? AND s.actor=? AND s.expires>? AND s.revoked IS NULL AND
                a.closed IS NULL AND NOT COALESCE(a.suspended,FALSE)
                """,jwt.getId(),jwt.getSubject(),System.currentTimeMillis());
            return active ? OAuth2TokenValidatorResult.success() :
                OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token"));
        };
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(JwtValidators.createDefaultWithIssuer(ISSUER),session));
        return decoder;
    }

    @Bean JwtEncoder encoder(SecretKey key) {
        return new NimbusJwtEncoder(new ImmutableSecret<>(key));
    }

    @Bean BCryptPasswordEncoder passwords() { return new BCryptPasswordEncoder(12); }

    @Bean SecurityFilterChain api(HttpSecurity http) throws Exception {
        // Stateless bearer tokens are sent explicitly, never read from cookies.
        return http.csrf(AbstractHttpConfigurer::disable)
            .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(r -> r
                .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
                .requestMatchers(HttpMethod.POST, "/api/v1/auth/register", "/api/v1/auth/login", "/api/v1/auth/recover").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/v1/calendar/*","/api/v1/places","/api/v1/explore","/api/v1/explore/media/*","/api/v1/live").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/v1/transport/amap", "/api/v1/transport/amap/status").permitAll()
                .requestMatchers("/api/v1/me", "/api/v1/me/**").authenticated()
                .anyRequest().denyAll())
            .oauth2ResourceServer(o -> o.jwt(j -> {})).build();
    }
}
