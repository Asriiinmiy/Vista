package cn.vista;

import static cn.vista.TravelData.*;
import java.io.*;
import java.nio.file.*;
import java.util.concurrent.*;
import javax.imageio.ImageIO;
import org.springframework.http.HttpStatus;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

record CommentAttachment(String kind, byte[] bytes) {
    private static final Semaphore slots = new Semaphore(2);
    static CommentAttachment convert(MultipartFile file) {
        require(!file.isEmpty() && file.getSize() <= 10*1024*1024);
        if(!slots.tryAcquire()) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        try {
            if("image/jpeg".equals(file.getContentType())){
                try(var in=ImageIO.createImageInputStream(file.getInputStream());
                    var out=new ByteArrayOutputStream()){
                    var reader=ImageIO.getImageReadersByFormatName("jpeg").next();
                    try{
                        reader.setInput(in,true,true);
                        require(reader.getWidth(0)<=4096 && reader.getHeight(0)<=4096);
                        require(ImageIO.write(reader.read(0),"jpeg",out) && out.size()<=10485760);
                        return new CommentAttachment("image",out.toByteArray());
                    }finally{ reader.dispose(); }
                }
            }
            require("video/mp4".equals(file.getContentType()) || "video/webm".equals(file.getContentType()));
            return transcode(file);
        }catch(InterruptedException e){
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        }catch(IOException e){
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }finally{ slots.release(); }
    }
    private static CommentAttachment transcode(MultipartFile file) throws IOException,InterruptedException {
        Path dir=Files.createTempDirectory("vista-clip-"), input=dir.resolve("source"), out=dir.resolve("clip.mp4");
        Process proc=null;
        try{
            file.transferTo(input);
            // Local container only. Never pass client-controlled names or retain metadata.
            var builder=new ProcessBuilder(System.getenv().getOrDefault("VISTA_FFMPEG","ffmpeg"),"-nostdin","-v","error",
                "-protocol_whitelist","file","-format_whitelist","mov,mp4,m4a,3gp,3g2,mj2,matroska,webm",
                "-threads","2","-max_pixels","16777216","-i",input.toString(),"-map","0:v:0","-map","0:a:0?",
                "-map_metadata","-1","-map_chapters","-1","-t","60","-vf",
                "scale=w='min(1280,iw)':h='min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,fps=24",
                "-c:v","libx264","-threads","2","-preset","veryfast","-pix_fmt","yuv420p","-crf","24",
                "-maxrate","1400k","-bufsize","2800k","-c:a","aac","-ac","2","-b:a","96k","-movflags","+faststart",out.toString())
                .redirectError(ProcessBuilder.Redirect.DISCARD).redirectOutput(ProcessBuilder.Redirect.DISCARD);
            try{proc=builder.start();}catch(IOException e){throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);}
            require(proc.waitFor(45,TimeUnit.SECONDS) && proc.exitValue()==0 && Files.size(out)>800 && Files.size(out)<16000000);
            return new CommentAttachment("video",Files.readAllBytes(out));
        }finally{
            if(proc!=null && proc.isAlive()) proc.destroyForcibly().waitFor();
            Files.deleteIfExists(input); Files.deleteIfExists(out); Files.deleteIfExists(dir);
        }
    }
}
