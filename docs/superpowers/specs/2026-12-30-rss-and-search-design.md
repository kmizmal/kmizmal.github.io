# RSS 订阅源与站内搜索设计

## 意图
为 Hexo 8.1.2 静态博客主题 ParticleX 增加可被订阅器消费的 RSS 订阅源，以及比现有归档页标题过滤更完整的站内搜索。保持 GitHub Pages 静态部署，不引入运行时服务。

## 目标
- 构建时生成根路径 atom.xml，包含有效的 Atom 1.0 feed、站点信息和公开文章的标题、链接、发布时间、摘要以及分类和标签信息。
- 主题导航提供清晰、可键盘访问的订阅链接，并在页面 head 中暴露 application/atom+xml alternate link。
- 构建时生成精简搜索索引，只包含公开文章的 URL、标题、摘要、标签、分类和时间；浏览器端按标题、摘要、标签、分类做大小写不敏感子串搜索。
- 新增独立的 /search/ 搜索页，复用现有 ParticleX 菜单、排版、颜色 token 和 reduced-motion 约定；在窄屏、键盘和屏幕阅读器场景可用。
- 空查询、无结果、索引加载失败和文章字段缺失都有稳定的用户反馈。

## 非目标
- 不实现服务端搜索、搜索统计、用户登录或动态 API。
- 不索引文章正文 HTML；方案只覆盖标题、摘要、标签、分类等轻量字段。
- 不引入大型搜索或动画组件库，也不引入中文分词依赖。
- 不改写现有归档页按年份折叠的行为；归档页现有标题过滤继续可用。

## 反目标
- 不让搜索索引或 Atom 暴露加密文章的密码、解密正文或其他隐藏正文内容。
- 不为一次功能添加长期维护的第三方运行时服务。
- 不牺牲现有无障碍语义、焦点可见性、移动端布局或构建可重复性。

## 约束
- 项目使用 Hexo 8.1.2、EJS 模板和原生浏览器 JavaScript；站点通过 GitHub Pages 输出 public 目录。
- 现有站点 URL 为 https://blog.[REDACTED:custom.name]，链接必须通过 Hexo 的 url_for 或配置 URL 生成，兼容子路径部署。
- 主题已有 theme.search.enable 配置和归档搜索交互；新功能应复用而不是破坏该配置。
- 现有 themes/particlex/source/js/main.js 使用 Vue 3 CDN 全局对象和原生 DOM，不能假设打包器或 TypeScript。
- 为生成器和搜索数据转换提供可重复的自动化验证；若项目没有测试框架，使用 Node 内置测试或构建产物断言，不新增重量级测试。

## 方案比较

### 方案 A：构建期精简索引（已选）
用本地 Hexo generator 在生成阶段输出 public/atom.xml 与 public/search-index.json。主题在独立搜索页加载 JSON，按标题、摘要、标签和分类过滤并渲染结果。优点是静态部署直接可用、索引体积和隐私风险可控、无需运行时服务；代价是不能检索正文内部任意词语。

### 方案 B：全文正文索引
把文章正文转换为纯文本并写入搜索索引，前端做全文子串匹配。优点是命中范围更广；代价是索引体积、首屏加载、中文分词质量和加密内容泄露风险都更高，与本次轻量增强目标不符。

### 方案 C：引入远程搜索服务
接入第三方搜索 API 或 SaaS。优点是可获得更强的检索能力；代价是运行时依赖、隐私、可用性、费用和静态站点部署复杂度增加，排除。

## 选定方案的实现边界
1. **公开文章筛选**：Atom 与搜索索引共用同一个公开文章集合。草稿、明确标记为加密或隐藏的文章在摘要提取前排除；测试用文章同时放置标题、摘要、密码和正文标记，确认这些值不出现在两份产物中。普通文章缺失摘要时只使用安全的纯文本兜底，不把 HTML 当纯文本直接拼接。
2. **RSS 生成**：新增 Hexo generator 脚本，收集公开文章，按日期倒序生成 Atom 1.0 XML。feed 使用 Atom 命名空间、稳定的 feed id、title、updated、author 和 self link；每个 entry 有稳定 id、title、alternate link、published、updated 和纯文本 summary，并转义标题、摘要、作者、URL、分类和标签。时间带时区并使用 ISO 8601。空站点仍生成结构有效、确定性 updated 的空 feed，不发网络请求。
3. **搜索索引**：同一构建扩展生成 search-index.json，字段为 url、title、summary、tags、categories、date。摘要沿用主题文章列表的清洗和截断规则，跳过加密或隐藏文章正文；生成稳定排序。theme.search.enable 为 false 时不生成该索引，且页面不显示搜索入口、不发起索引请求。
4. **搜索界面**：新增独立 /search/ 页面，避免模态焦点陷阱。页面提供带 label 的输入框、结果计数、结果链接、无结果提示、加载失败提示和清空按钮；结果只渲染安全文本，链接只接受生成的站内文章 URL。状态使用 aria-live，清空后恢复焦点，支持键盘操作并遵守 reduced-motion。
5. **导航与元数据**：在主题菜单中增加可配置的订阅链接和搜索链接；在页面 head 中添加 Atom alternate link。订阅始终可用；搜索入口和索引完全受 theme.search.enable 控制。
6. **路径与验证**：本地 generator 返回不带前导斜杠或 public/ 的两条路由，由 Hexo 写入 public/atom.xml 和（启用时）public/search-index.json。测试以 /blog/ 子路径配置验证 Atom 绝对地址、索引地址、页面链接均只含一次前缀；解析 XML 而非只做字符串匹配，核对命名空间、字段、转义、时间和空站；解析 JSON 核对 schema、排序、隐私过滤和开关。

## 留给实现者的决策
- 采用项目现有 Hexo 扩展习惯选择 generator 文件位置与注册方式，不引入 hexo-generator-feed，除非构建验证证明本地 generator 无法可靠覆盖需求。
- 使用现有主题菜单和页面模板实现 /search/，不新增模态窗口或焦点循环。
- 搜索只匹配 title、summary、tags、categories，不匹配 URL 或日期；结果链接和文本必须经过模板或 DOM 安全处理，不能把索引内容作为 HTML 注入。
- 公开文章筛选和摘要转换抽成可单测的纯函数，RSS 与 JSON 共用，避免两份产物边界漂移。

## Builder check 记录
独立 builder check 结论：PASS，无阻塞项。已根据审阅建议明确 Atom 命名空间、稳定 id、self/alternate 链接、published/updated、纯文本摘要、XML 转义、空站确定性输出、加密和隐藏文章在摘要提取前整体排除、/blog/ 子路径验收、theme.search.enable=false 时不生成索引且不请求、搜索字段和安全文本渲染边界，以及可执行的无障碍状态验收。
