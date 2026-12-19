package cn.vista;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.nio.charset.StandardCharsets;

import java.util.*;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import org.springframework.security.oauth2.jwt.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1")
class AccountController {
    private final AccountMapper accounts;
    private final BCryptPasswordEncoder passwords;
    private final SessionService sessions;
    private final TravelData data;
    private final String dummyHash;

    AccountController(AccountMapper accounts, BCryptPasswordEncoder passwords, SessionService sessions, TravelData data) {
        this.accounts = accounts;
        this.passwords = passwords;
        this.sessions = sessions;
        this.data = data;
        this.dummyHash = passwords.encode(UUID.randomUUID().toString());
    }

    record Credentials(@NotBlank @Pattern(regexp="[a-zA-Z0-9_]{3,32}") String username,
                       @NotBlank @Size(min=8, max=72) String password) {}
    record Profile(@NotBlank @Size(max=16) String name, @NotNull @Size(max=80) String bio,
                   @NotNull @Pattern(regexp="girl|tour|man|alone|woods|sea") String avatar) {}
    record Topics(@NotNull @Size(max=12) Set<String> interests,
                  @NotNull @Size(max=12) Set<String> hiddenTopics) {}
    record Me(String id, String username, String name, String avatar, String bio,
              List<String> interests, List<String> hiddenTopics) {}
    record Login(String token, Me data) {}
    private static final Set<String> TOPICS = Set.of("摄影","徒步","人文","美食","海边","攻略","安利","避雷","日记","探店","住宿","避坑");

    private void validate(Credentials input) {
        if (input.password().getBytes(StandardCharsets.UTF_8).length > 72)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    }

    private Me view(Account account) {
        if (account == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        var likes = new ArrayList<String>();
        var hidden = new ArrayList<String>();
        for (var t : accounts.topics(account.id))
            ("hide".equals(t.preference()) ? hidden : likes).add(t.topic());
        return new Me(account.id, account.username, account.nickname, account.avatar, account.bio, likes, hidden);
    }

    private Login session(Account account) {
        return new Login(sessions.start(account.id), view(account));
    }

    @PostMapping("/auth/register")
    @Transactional
    @ResponseStatus(HttpStatus.CREATED)
    public Login register(@Valid @RequestBody Credentials input) {
        validate(input);
        var account = new Account();
        account.id = UUID.randomUUID().toString();
        account.username = input.username().toLowerCase(Locale.ROOT);
        account.nickname = input.username().substring(0, Math.min(16, input.username().length()));
        account.passwordHash = passwords.encode(input.password());
        account.avatar = "woods";
        account.bio = "";
        try { accounts.insert(account); }
        catch (DuplicateKeyException e) { throw new ResponseStatusException(HttpStatus.CONFLICT); }
        return session(account);
    }

    @PostMapping("/auth/login")
    @Transactional(noRollbackFor=ResponseStatusException.class)
    public Login login(@Valid @RequestBody Credentials input) {
        validate(input);
        var account = accounts.find(input.username().toLowerCase(Locale.ROOT));
        if(account!=null) {
            accounts.lock(account.id);
            sessions.check(account.id);
        }
        if (!passwords.matches(input.password(), account == null ? dummyHash : account.passwordHash) || account == null) {
            if(account!=null) sessions.failure(account.id);
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        if(!data.exists("SELECT id FROM account WHERE id=? AND password_hash=? FOR UPDATE",account.id,account.passwordHash))
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        return session(account);
    }


    record Password(@NotBlank @Size(max=72) String current) {}
    record Reset(@NotBlank @Size(max=32) String username,@NotBlank @Size(max=64) String code,
                 @NotBlank @Size(min=8,max=72) String password) {}
    record Change(@NotBlank @Size(max=72) String current,@NotBlank @Size(min=8,max=72) String password) {}
    private Account verify(Jwt jwt,String password) {
        String id=jwt.getSubject();
        accounts.lock(id);
        sessions.check(id);
        Account account=accounts.selectById(id);
        if(!passwords.matches(password,account.passwordHash)) {
            sessions.failure(id);
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        return account;
    }

    @GetMapping("/me/security")
    Map<String,Object> security(@AuthenticationPrincipal Jwt user) {
        String u=user.getSubject();
        var rows=data.db.queryForList("SELECT id,device,started,expires,revoked FROM login_session WHERE actor=? ORDER BY started DESC LIMIT 50",u);
        var failures=data.db.queryForList("SELECT device,attempted FROM failed_login WHERE actor=? ORDER BY attempted DESC LIMIT 10",u);
        return Map.of("current",user.getId(),"sessions",rows,"failures",failures,"recovery",data.exists("SELECT actor FROM recovery_key WHERE actor=?",u));
    }

    @PostMapping("/me/renew")
    Map<String,String> renew(@AuthenticationPrincipal Jwt user) {
        return Map.of("token",sessions.renew(user));
    }

    @DeleteMapping("/me/sessions/{id}")
    void revoke(@AuthenticationPrincipal Jwt user,@PathVariable String id) {
        if(id.equals("others")) data.db.update("UPDATE login_session SET revoked=? WHERE actor=? AND id<>? AND revoked IS NULL",
            System.currentTimeMillis(),user.getSubject(),user.getId());
        else sessions.revoke(user.getSubject(),id.equals("current")?user.getId():TravelData.key(id));
    }

    @PostMapping("/me/recovery")
    @Transactional(noRollbackFor=ResponseStatusException.class)
    public Map<String,String> issue(@AuthenticationPrincipal Jwt user,@Valid @RequestBody Password input) {
        var account=verify(user,input.current());
        return Map.of("code",sessions.issue(account.id));
    }

    void changePassword(Account account,String password) {
        validate(new Credentials(account.username,password));
        data.db.update("UPDATE account SET password_hash=? WHERE id=?",passwords.encode(password),account.id);
        data.db.update("DELETE FROM recovery_key WHERE actor=?",account.id);
        sessions.revoke(account.id,null);
    }

    @PostMapping("/me/password")
    @Transactional(noRollbackFor=ResponseStatusException.class)
    public void change(@AuthenticationPrincipal Jwt user,@Valid @RequestBody Change input) {
        var account=verify(user,input.current());
        TravelData.require(!input.current().equals(input.password()));
        changePassword(account,input.password());
    }

    @PostMapping("/auth/recover")
    @Transactional(noRollbackFor=ResponseStatusException.class)
    public void recover(@Valid @RequestBody Reset input) {
        Account account=accounts.find(input.username().toLowerCase(Locale.ROOT));
        if(account==null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        accounts.lock(account.id);
        sessions.check(account.id);
        if(!data.exists("SELECT actor FROM recovery_key WHERE actor=? AND digest=? FOR UPDATE",account.id,SessionService.digest(input.code()))) {
            sessions.failure(account.id);
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        changePassword(account,input.password());
    }

    @PostMapping("/me/close")
    @Transactional(noRollbackFor=ResponseStatusException.class)
    public void close(@AuthenticationPrincipal Jwt user,@Valid @RequestBody Password input) {
        var account=verify(user,input.current());
        String u=account.id;
        TravelData.conflict(!data.exists("""
            SELECT r.id FROM recruitment r JOIN membership m ON m.team=r.id
            WHERE r.owner_id=? AND m.actor<>?
            """,u,u));
        sessions.revoke(u,null);
        data.db.update("INSERT INTO account_state(actor,closed) VALUES(?,?) ON DUPLICATE KEY UPDATE closed=VALUES(closed)",u,System.currentTimeMillis());
        data.db.update("UPDATE account SET nickname='已注销',avatar='woods',bio='',password_hash=? WHERE id=?",passwords.encode(TravelData.id()),u);
        data.db.update("UPDATE publication SET withdrawn=TRUE WHERE author=?",u);
        data.db.update("UPDATE recruitment SET content=JSON_SET(content,'$.closed',CAST('true' AS JSON)) WHERE owner_id=?",u);
        data.db.update("UPDATE application SET state='已退出' WHERE actor=? AND state IN ('待审核','已通过')",u);
        data.db.update("DELETE FROM membership WHERE actor=?",u);
        data.db.update("DELETE FROM staff WHERE actor=?",u);
        data.db.update("DELETE FROM destination_mark WHERE actor=?",u);
        data.db.update("DELETE FROM trip_mark WHERE actor=?",u);
        data.db.update("DELETE FROM assistant_turn WHERE actor=?",u);
        data.db.update("DELETE FROM following WHERE actor=? OR target=?",u,u);
        data.db.update("DELETE FROM saved_folder WHERE actor=?",u);
        data.db.update("DELETE FROM library_event WHERE actor=?",u);
        data.db.update("DELETE FROM reaction WHERE actor=?",u);
        data.db.update("DELETE FROM recovery_key WHERE actor=?",u);
        data.db.update("DELETE FROM personal_document WHERE owner_id=?",u);
        data.db.update("DELETE FROM media WHERE owner_id=? AND private_photo",u);
        data.db.update("DELETE FROM reminder_task WHERE actor=?",u);
        data.db.update("DELETE FROM trip_rules WHERE actor=?",u);
        data.db.update("DELETE FROM inbox WHERE recipient=?",u);
        data.db.update("UPDATE recruitment SET trip_id=NULL WHERE owner_id=?",u);
        data.db.update("DELETE FROM trip WHERE owner_id=?",u);
        accounts.clearTopics(u);
    }

    @GetMapping("/me")
    public Me me(@AuthenticationPrincipal Jwt user) {
        return view(accounts.selectById(user.getSubject()));
    }

    @PutMapping("/me")
    @Transactional
    public Me profile(@AuthenticationPrincipal Jwt user, @Valid @RequestBody Profile input) {
        Account a = accounts.selectById(user.getSubject());
        if (a == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        a.nickname = input.name().strip();
        a.bio = input.bio().strip();
        a.avatar = input.avatar();
        accounts.updateProfile(a);
        return view(a);
    }

    @PutMapping("/me/preferences")
    @Transactional
    public Me preferences(@AuthenticationPrincipal Jwt user, @Valid @RequestBody Topics input) {
        var labels = new HashSet<>(input.interests());
        labels.addAll(input.hiddenTopics());
        if (labels.contains(null) || !TOPICS.containsAll(labels)
                || !Collections.disjoint(input.interests(), input.hiddenTopics()))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        String id = user.getSubject();
        if (accounts.lock(id) == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        accounts.clearTopics(id);
        input.interests().forEach(t -> accounts.setTopic(id, t, "prefer"));
        input.hiddenTopics().forEach(t -> accounts.setTopic(id, t, "hide"));
        return view(accounts.selectById(id));
    }

    // Validation exceptions may contain rejected credential values. Do not log or echo them.
    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<Void> invalidInput() {
        return ResponseEntity.badRequest().build();
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Void> status(ResponseStatusException error) {
        return ResponseEntity.status(error.getStatusCode()).build();
    }
}
