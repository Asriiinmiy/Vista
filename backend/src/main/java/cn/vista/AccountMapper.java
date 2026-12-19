package cn.vista;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import java.util.List;
import org.apache.ibatis.annotations.*;

@Mapper
interface AccountMapper extends BaseMapper<Account> {
    record Preference(String topic, String preference) {}

    @Select("SELECT * FROM account WHERE username=#{username}")
    Account find(String username);

    @Select("SELECT id FROM account WHERE id=#{id} FOR UPDATE")
    String lock(String id);

    @Select("SELECT topic, preference FROM content_preference WHERE account_id=#{id} ORDER BY topic")
    List<Preference> topics(String id);

    @Delete("DELETE FROM content_preference WHERE account_id=#{id}")
    void clearTopics(String id);

    @Insert("INSERT INTO content_preference(account_id,topic,preference) VALUES(#{id},#{topic},#{value})")
    void setTopic(@Param("id") String id, @Param("topic") String topic, @Param("value") String value);

    @Update("UPDATE account SET nickname=#{nickname}, avatar=#{avatar}, bio=#{bio} WHERE id=#{id}")
    void updateProfile(Account account);
}
