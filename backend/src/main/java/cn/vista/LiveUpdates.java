package cn.vista;

import jakarta.servlet.ServletContext;
import jakarta.websocket.*;
import jakarta.websocket.server.*;
import java.io.IOException;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.*;

// Only invalidations cross the socket. All reads and mutations go through the authenticated API.
@Component
public class LiveUpdates {
    public record Changed(String user) {}
    private final Map<Session,Jwt> connected=new ConcurrentHashMap<>();
    private final ServletContext context;
    private final JwtDecoder decoder;

    LiveUpdates(ServletContext context,JwtDecoder decoder) {
        this.context=context; this.decoder=decoder;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void register() throws DeploymentException {
        var server=(ServerContainer)context.getAttribute(ServerContainer.class.getName());
        if(server==null) return;
        server.addEndpoint(ServerEndpointConfig.Builder.create(Channel.class,"/api/v1/live")
            .configurator(new ServerEndpointConfig.Configurator(){
                @Override public <T> T getEndpointInstance(Class<T> type) {
                    return type.cast(new Channel(LiveUpdates.this));
                }
            }).build());
    }

    @TransactionalEventListener(phase=TransactionPhase.AFTER_COMMIT,fallbackExecution=true)
    public void update(Changed change) {
        connected.forEach((s,jwt)->{
            if(!change.user().equals(jwt.getSubject()))return;
            if(!s.isOpen() || jwt.getExpiresAt().isBefore(Instant.now())) {close(s);return;}
            try {
                s.getAsyncRemote().sendText("refresh",result->{if(!result.isOK())close(s);});
            }catch(IllegalStateException e){close(s);}
        });
    }
    private void close(Session s){
        connected.remove(s);
        try { s.close(); } catch(IOException|IllegalStateException ignored){}
    }

    public static class Channel extends Endpoint {
        private final LiveUpdates hub;
        Channel(LiveUpdates hub){this.hub=hub;}
        @Override public void onOpen(Session s,EndpointConfig config){
            s.setMaxIdleTimeout(10000);
            s.setMaxTextMessageBufferSize(4096);
            s.addMessageHandler(String.class,(MessageHandler.Whole<String>) token->{
                try {
                    var jwt=hub.decoder.decode(token);
                    hub.connected.put(s,jwt);
                    s.setMaxIdleTimeout(90000);
                    s.getAsyncRemote().sendText("ready");
                }catch(JwtException|IllegalArgumentException e){hub.close(s);}
            });
        }
        @Override public void onClose(Session s,CloseReason reason){hub.connected.remove(s);}
        @Override public void onError(Session s,Throwable error){hub.close(s);}
    }
}
