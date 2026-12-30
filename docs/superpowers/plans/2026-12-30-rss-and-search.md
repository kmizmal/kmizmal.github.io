# RSS 订阅源与站内搜索 Implementation Plan

> For agentic workers: REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** 为 Hexo 8.1.2 ParticleX 站点增加静态 Atom 订阅源、构建期精简搜索索引和可访问的 /search/ 搜索页。

**Architecture:** 根目录 scripts/ 放置无主题耦合的纯数据模块与 Hexo generator。纯模块负责公开文章筛选、纯文本摘要、稳定排序、搜索 JSON 和 Atom 1.0 XML；generator 从 locals 取得文章、绑定 Hexo URL helper 并返回 atom.xml 与（搜索启用时）search-index.json 两条路由。主题通过独立搜索布局和 useSiteSearch() 加载索引，现有归档标题过滤保持不变。

**Tech Stack:** Hexo 8.1.2 generator API、EJS、Vue 3 CDN、原生浏览器 JavaScript、Sass、Node node:test、已有 Cheerio 1.2.0；不新增运行时或测试依赖。

**Spec:** docs/superpowers/specs/2026-12-30-rss-and-search-design.md

## Global Constraints

- 构建目标是静态 GitHub Pages，生成产物位于 public/，不依赖运行时服务或网络搜索 API。
- 站点使用 Hexo 8.1.2、EJS 和原生浏览器 JavaScript；不要假设 bundler 或 TypeScript。
- Atom 与搜索索引共用公开文章集合；草稿、hidden、secret、encrypted 或 password 文章在摘要提取前整体排除。
- 搜索索引字段固定为 url、title、summary、tags、categories、date；搜索只匹配 title、summary、tags、categories，不匹配 URL 或日期。
- theme.search.enable 为 false 时不显示搜索入口、不发起索引请求、不生成 search-index.json；Atom 订阅仍生成。
- URL 必须通过 Hexo 的 url_for 或等价的配置 URL 组合生成；generator 路由不带前导斜杠或 public/；验证 /blog/ 子路径前缀只出现一次。
- 所有搜索结果使用安全文本渲染，不把索引值作为 HTML 注入；搜索链接限定为生成的站内文章 URL。
- 遵守现有键盘可达性、焦点可见性和 prefers-reduced-motion 约定；不引入模态窗口或焦点循环。
- 先写失败测试并看到预期失败，再写最小生产代码；每个任务完成后运行专项测试及完整构建验证。

## Review Focus

- 加密或隐藏文章的标题、摘要、密码和正文标记不能出现在 Atom 或 JSON；Task 1 隐私测试覆盖。
- XML 特殊字符、分类标签属性、HTML 实体和空站点必须仍能解析；Task 1 Atom 测试覆盖。
- /blog/ 子路径不得重复或丢失，Atom URL 必须绝对；Task 1 和 Task 4 路径测试覆盖。
- 搜索关闭时必须没有菜单入口、索引请求或索引文件，RSS 不受影响；Task 2 和 Task 4 覆盖。
- 空查询、无命中、加载失败、清空和键盘读屏状态必须可理解；Task 3 DOM 断言和人工键盘验收覆盖。

---

### Task 1: 共享数据模块与 Hexo Atom/JSON generator

Files:
- Create scripts/rss-search-data.js
- Create scripts/rss-search-generator.js
- Create tests/feed-search.test.js
- Modify package.json（增加 test 脚本）

Interfaces:
- isPublicPost(post) -> boolean：在摘要提取前排除 draft、hidden、secret、encrypted、password 文章。
- summaryFor(post) -> string：按 description、excerpt、首个正文段落提取纯文本，归一化空白并生成最多 100 字句子预览。
- collectEntries(posts, urlFor) -> Array<{url:string,title:string,summary:string,tags:string[],categories:string[],date:string}>：按日期倒序、URL 作为稳定次序键排序。
- renderAtom(entries, metadata) -> string：输出带 Atom 命名空间的 Atom 1.0 XML。
- renderSearchIndex(entries) -> string：输出固定字段的 UTF-8 JSON 数组。
- 注册 hexo.extend.generator.register("rss-search", function(locals) { ... })，返回 atom.xml 及启用搜索时的 search-index.json 两条路由。

- [ ] Step 1: Write failing pure-function tests
  - 使用 node:test、node:assert/strict 和 cheerio，测试 isPublicPost 排除 secret、encrypted、password、hidden、draft。
  - 测试特殊字符文章生成 Atom 后，XML 解析得到原始标题、摘要、标签和分类；断言 feed/entry 的 id、title、updated、published、alternate、summary、author、self 存在。
  - 测试空文章集合生成有效 Atom 和 []，更新时间确定性；测试搜索 JSON 字段精确。
  - 测试含密码、秘密摘要和正文标记的文章不出现在 Atom/JSON 任何字符串中。
- [ ] Step 2: Run bun test ./tests/feed-search.test.js，预期因模块不存在而失败，且不是测试语法错误。
- [ ] Step 3: Implement scripts/rss-search-data.js。XML 文本和属性统一 escape；摘要去除 script/style/template/pre/noscript 与标签并解码常见实体；无效或缺失日期使用确定性 UTC epoch 兜底。Atom 使用稳定 feed id、title、updated、author、self；entry 使用文章绝对 URL 作为 id，含 title、alternate、published、updated、纯文本 summary 及转义 category term。空 feed 仍保留合法 namespace、站点信息、self link 和确定性 updated。
- [ ] Step 4: Implement scripts/rss-search-generator.js。读取 locals.posts.data，绑定 hexo.extend.helper.get("url_for").bind(hexo)，用 new URL(urlFor(path), config.url).href 形成 Atom 绝对地址，保持 root/subpath 只出现一次。Atom 始终返回，JSON 仅在启用时返回；不使用 router、不设置 layout、不访问网络。
- [ ] Step 5: 在 package.json 增加 test 脚本且不修改依赖或 lockfile；运行 bun test ./tests/feed-search.test.js，预期 PASS。
- [ ] Step 6: Commit：git add scripts/rss-search-data.js scripts/rss-search-generator.js tests/feed-search.test.js package.json；git commit -m "feat: generate atom feed and search index"。

### Task 2: RSS 导航入口与 Atom autodiscovery

Files:
- Modify themes/particlex/_config.yml:52-73
- Modify themes/particlex/layout/layout.ejs:16-58
- Modify themes/particlex/layout/menu.ejs only if generic menu structure needs it
- Test tests/feed-search.test.js

Interfaces:
- Consumes Task 1 /atom.xml.
- Produces menu label 订阅 linking to url_for(/atom.xml) and exactly one link rel="alternate" type="application/atom+xml" per HTML page.

- [ ] Step 1: Add failing integration assertions for public/index.html, public/atom.xml, subscription link, Atom alternate link and root path.
- [ ] Step 2: Run bun run clean && bun run build && bun test ./tests/feed-search.test.js; RSS assertions must fail against current site.
- [ ] Step 3: Add a configurable 订阅 menu item using the existing menu calculation and add one Atom alternate link in layout.ejs via url_for(/atom.xml); do not hand-build the domain or duplicate injection.
- [ ] Step 4: Rerun clean, build and tests; expect all RSS assertions PASS.
- [ ] Step 5: Commit with message feat: add atom subscription discovery.

### Task 3: 独立搜索页、客户端交互和样式

Files:
- Create source/search/index.md
- Create themes/particlex/layout/search.ejs
- Create themes/particlex/source/css/search.scss
- Create themes/particlex/styles/_search.scss
- Modify themes/particlex/layout/layout.ejs:2-8,75-88
- Modify themes/particlex/layout/import.ejs:77-84
- Modify themes/particlex/source/js/main.js（增加 useSiteSearch() 并合并到 createSite()）
- Test tests/feed-search.test.js

Interfaces:
- Consumes /search-index.json and a theme.search.enable data attribute from layout/search.ejs.
- Produces useSiteSearch() refs/handlers searchQuery, searchResults, searchStatus, searchError, searchLoading, searchInput, clearSiteSearch。
- Matches normalized title, summary, tags and categories only; result links/text use v-text or bound attributes, never v-html。

- [ ] Step 1: Add failing assertions for /search/ page, labeled search input, clear button, role=status aria-live=polite status, error region, enabled menu and disabled no-request behavior.
- [ ] Step 2: Run clean, build and tests; assertions must fail because no search page/useSiteSearch exists.
- [ ] Step 3: Add source/search/index.md with layout search and title 站内搜索. In layout.ejs detect page.layout === "search" before photo and render partial("search"); map type search to search stylesheet in import.ejs. layout/search.ejs renders an enabled data URL for search-index.json, or a text-only disabled state without an index URL.
- [ ] Step 4: Implement useSiteSearch() in main.js. On mounted search page only, fetch once; expose loading, failure, empty-query, no-match and result-count statuses through aria-live. Normalize lower-case and whitespace. Preserve stable index order. Bind text/href safely, validate same-origin generated URLs, clear and focus input, and do not fetch when disabled. Keep useArchive unchanged; run codegraph sync after editing.
- [ ] Step 5: Add responsive Sass with existing tokens, visible focus, minimum 44px controls, readable summaries and narrow-screen wrapping; no modal or reduced-motion violation.
- [ ] Step 6: Rerun clean, build and tests; expect search page and accessibility assertions PASS.
- [ ] Step 7: Commit with message feat: add accessible site search page.

### Task 4: CI/产物集成验收与全分支审查

Files:
- Modify .github/workflows/build.yml:10-17,53-78
- Modify tests/feed-search.test.js for complete artifact assertions

Interfaces:
- Consumes all previous generator and theme outputs.
- Adds CI coverage for scripts, tests, Atom, JSON, search page and root/subpath checks without new dependencies.

- [ ] Step 1: Extend tests to parse public/atom.xml and public/search-index.json, assert entry count matches generated public article links, all result links are same-origin/site-root, and no secret marker occurs. Add an isolated fixture/helper assertion for search.enable=false proving Atom remains while JSON is omitted.
- [ ] Step 2: Run bun test ./tests/feed-search.test.js; any failure must identify a concrete missing output or switch boundary and be fixed in production code.
- [ ] Step 3: Add scripts/** and tests/** to workflow push paths; after bun x hexo generate run bun test ./tests/feed-search.test.js; do not run bun add gifsicle locally or modify manifests for this feature.
- [ ] Step 4: Run bun run clean; bun run build; bun test ./tests/feed-search.test.js; git diff --check; git status --short --branch. Expect valid Atom 1.0, fixed JSON schema, no private markers, accessible /search/ states and clean diff.
- [ ] Step 5: Commit with message test: verify rss and search artifacts in ci.
- [ ] Step 6: Perform whole-branch review against the spec, inspect public/atom.xml, public/search-index.json and public/search/index.html, and report exact build/test evidence. Do not push or publish.
