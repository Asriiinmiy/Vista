# 望野 · 导航与液态玻璃

在 [本机开发站](http://127.0.0.1:5173/discover) 打开「发现」，向上滚动，让不同明暗的照片从底栏下方经过。桌面浏览器可以把窗口缩到 860 像素以内查看手机导航。

| 操作 | 界面行为 |
| --- | --- |
| 切换发现、找搭子、行程、我的 | 平级切换不出现返回。再次点当前手机栏目回到页顶。中间的加号打开发布面板 |
| 打开目的地 | 在电脑通过顶栏平级访问。在手机通过发现页进入，返回键随顶栏显示 |
| 打开详情、设置子页 | 优先返回来路，直接打开链接时回到对应上级。手机返回键放在顶栏左侧 |
| 阅读笔记 | 手机收起底栏，顶栏加号仍可发布。可直接点击「从笔记提取行程」 |
| 滑动首页专题 | 新旧照片交叠淡化，控件随画面重新取色。系统减少动态效果时直接切换 |
| 我的 → 设置 → 界面外观 | 浅色和深色两种材质独立调节，跟随本机账号保存。0% 仍保留文字可读所需的底色。可恢复默认 |

## 截图

[原首页](ui/after/discover-390.png) · [手机首页](ui/glass/home-390.png) · [照片流](ui/glass/feed-390.png) · [行程](ui/glass/tab-trips-390.png) · [阅读](ui/glass/detail-390.png) · [外观](ui/glass/appearance-390.png) · [减少透明度](ui/glass/solid-390.png) · [桌面首页](ui/glass/home-1440.png)

## 接入方式与限制

通过 [RedSkill](https://redskill.xiaohongshu.net/install.md) 安装 kubai-liquid-glass 1.0.1，项目本地打包 [Glasswork v1.1.0](https://github.com/kubai087/glasswork/tree/v1.1.0)。官方 RedSkill 0.1.0 的启动器和文件锁面向 Unix，本机采用 Windows 命令入口、msvcrt 文件锁和 UUID 临时文件名。后续升级官方 CLI 时需要留意兼容性。网站本身不依赖这套命令行工具。

Chromium 在手机底栏和专题按钮上启用 SVG 边缘折射。收藏键和专题按钮采样本地照片以调整图标明暗。顶栏、相册计数和相册方向键只使用磨砂效果。正文、手帐纸页和输入控件保持实底。未引入额外的 WebGL 渲染层。Safari 与 Firefox 走 CSS 磨砂路径，尚未实机验证。

## 改动文件

以下路径相对 frontend。自动生成的构建文件和各轮浏览器截图另存。

- 导航及页面入口包括 index.html、src/App.vue、src/main.ts、src/components/Back.vue、src/pages/Mates.vue、src/pages/Me.vue、src/pages/Places.vue、src/pages/Trips.vue。
- 交互和材质包括 src/glass.ts、src/glass.css、src/style.css、src/edition.css、src/home.css、src/pages/Discover.vue、src/components/PostGrid.vue、src/components/PhotoGallery.vue。
- 账号外观偏好位于 src/model.ts 和 src/pages/Settings.vue。
- src/vendor/glasswork 下有 LICENSE、glass.css、adapt.js、adapt.d.ts、lens.js、lens.d.ts。CSS 隔离了文字色变量并去掉调试页和圆角规则。
- 测试和脚本包括 package.json、test/settings.mjs、test/glass.mjs。本说明位于项目 docs/glass.md。

运行开发服务器后，在 frontend 下执行 npm run glass 检查四档屏宽的切换、详情返回、连续发布入口、照片切换、偏好持久化和系统辅助显示。执行 node test/review.mjs glass 复查主要页面与弹窗并更新截图。
