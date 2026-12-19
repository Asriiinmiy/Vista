package cn.vista;

import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.IdType;

public class Account {
    @TableId(type = IdType.INPUT)
    public String id;
    public String username;
    public String passwordHash;
    public String nickname;
    public String avatar;
    public String bio;
}
