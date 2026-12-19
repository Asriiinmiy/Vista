package cn.vista;

import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.net.*;
import java.net.http.*;
import java.time.Duration;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
class ModelGateway {
    private final String endpoint,name,secret;
    private final TravelData data;
    private final HttpClient client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).build();
    private final Semaphore slots=new Semaphore(5);
    ModelGateway(TravelData d,@Value("${VISTA_MODEL_URL:}") String url,@Value("${VISTA_MODEL:}") String model,
        @Value("${VISTA_MODEL_KEY:}") String key){data=d;endpoint=url;name=model;secret=key;}
    boolean configured(){
        if(endpoint.isBlank()||name.isBlank())return false;
        try{
            URI uri=URI.create(endpoint);
            return uri.getUserInfo()==null && uri.getHost()!=null &&
                ("https".equals(uri.getScheme())||("http".equals(uri.getScheme())&&"127.0.0.1".equals(uri.getHost())));
        }catch(IllegalArgumentException e){return false;}
    }
    interface Writer {void emit(String text)throws IOException;}
    String answer(ArrayNode messages,Writer emit) throws IOException, InterruptedException {
        if(!configured()||!slots.tryAcquire())throw new IOException();
        try{
            var body=data.mapper.createObjectNode().put("model",name).put("stream",true).put("max_tokens",1200);
            body.set("messages",messages);
            var request=HttpRequest.newBuilder(URI.create(endpoint)).timeout(Duration.ofSeconds(40))
                .header("Content-Type","application/json").header("Accept","text/event-stream");
            if(!secret.isBlank())request.header("Authorization","Bearer "+secret);
            var response=client.send(request.POST(HttpRequest.BodyPublishers.ofString(body.toString())).build(),HttpResponse.BodyHandlers.ofInputStream());
            var reply=new StringBuilder();
            try(var stream=response.body();var reader=new BufferedReader(new InputStreamReader(stream,StandardCharsets.UTF_8))){
                if(response.statusCode()!=200)throw new IOException();
                var finished=new java.util.concurrent.atomic.AtomicBoolean();
                CompletableFuture.delayedExecutor(45,TimeUnit.SECONDS).execute(()->{
                    if(!finished.get())try{stream.close();}catch(IOException ignored){}
                });
                int bytes=0;
                boolean complete=false;
                for(String line;(line=reader.readLine())!=null;){
                    bytes+=line.length();
                    if(bytes>2000000||reply.length()>12000)throw new IOException();
                    if(!line.startsWith("data:"))continue;
                    String payload=line.substring(5).strip();
                    if(payload.equals("[DONE]")){complete=true;break;}
                    var delta=data.mapper.readTree(payload).path("choices").path(0).path("delta").path("content");
                    if(delta.isTextual()&&!delta.asText().isEmpty()){reply.append(delta.asText());emit.emit(delta.asText());}
                }
                finished.set(true);
                if(!complete||reply.toString().isBlank())throw new IOException();
            }
            return reply.toString();
        }finally{slots.release();}
    }
}
