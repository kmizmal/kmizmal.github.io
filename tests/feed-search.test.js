'use strict';

const { test } = require(process.versions.bun ? 'bun:test' : 'node:test');
const assert = require('node:assert/strict');
const { existsSync, readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const { parse } = require('hexo-front-matter');
const { load } = require('cheerio');
const {
  isPublicPost, summaryFor, collectEntries, renderAtom, renderSearchIndex
} = require('../scripts/rss-search-data');

const site = {
  title: '笔记 <&>', author: 'A & B', url: 'https://example.org/blog/',
  feedUrl: 'https://example.org/blog/atom.xml'
};
const urlFor = path => `/blog/${path}`;
const published = '2026-12-29T16:00:00.000Z';
const epoch = '1970-01-01T00:00:00.000Z';

test('private posts are filtered before reading any summary or publishing metadata', () => {
  const posts = [
    { draft: true }, { layout: 'draft' }, { published: false }, { hidden: true },
    { secret: '' }, { secret: 'private-key' }, { encrypted: true }, { password: 'private-password' }
  ].map(flags => ({
    ...flags, title: 'private-title', path: 'private-path', excerpt: 'private-excerpt',
    content: '<p>private-body</p>', get description() { throw new Error('private-description'); }
  }));
  for (const post of posts) assert.equal(isPublicPost(post), false);
  const entries = collectEntries(posts, urlFor);
  assert.deepEqual(entries, []);
  assert.doesNotMatch(renderAtom(entries, site) + renderSearchIndex(entries), /private-/);
});

test('preview uses description, excerpt, then the first nonempty paragraph as plain text', () => {
  assert.equal(summaryFor({ description: 'A&nbsp; <b>&amp;</b><br>B。下一句。', excerpt: 'wrong' }), 'A & B。');
  assert.equal(summaryFor({ description: ' ', excerpt: '<p>Hello</p><p>&#x4E16;界</p>' }), 'Hello 世界');
  const noise = ['script', 'style', 'template', 'pre', 'noscript'].map(tag => `<${tag}>skip</${tag}>`).join('');
  assert.equal(summaryFor({ excerpt: noise, content: '<p> </p><p>正文</p><p>不要索引正文</p>' }), '正文');
  assert.equal(summaryFor({ content: '<h2>No paragraph</h2>' }), '');
  assert.equal(summaryFor({ description: '字'.repeat(99) + '🌱🌱' }), '字'.repeat(99) + '🌱');
});

test('blank or invalid titles have a readable fallback without rewriting valid titles', () => {
  const posts = ['   ', {}, 2026, '  原标题  '].map((title, i) => ({ path: String(i), title }));
  assert.deepEqual(collectEntries(posts, urlFor).map(entry => entry.title),
    ['未命名文章', '未命名文章', '2026', '  原标题  ']);
});

test('the compact JSON schema is ordered by newest date and then URL', () => {
  const posts = [
    { path: 'z', date: 'invalid' }, { path: 'b', date: new Date(published) },
    { path: 'a', date: '2026-12-30T00:00:00+08:00', title: '标题', description: '摘要',
      tags: { data: [{ name: '标签' }] }, categories: [{ name: '分类' }], content: 'wrong' }
  ];
  const entries = collectEntries(posts, urlFor);
  assert.deepEqual(entries.map(entry => entry.url), ['/blog/a', '/blog/b', '/blog/z']);
  assert.deepEqual(entries[0], {
    url: '/blog/a', title: '标题', summary: '摘要', tags: ['标签'], categories: ['分类'], date: published
  });
  assert.deepEqual(entries[2], {
    url: '/blog/z', title: '未命名文章', summary: '', tags: [], categories: [], date: epoch
  });
  assert.deepEqual(JSON.parse(renderSearchIndex(entries)), entries);
});

test('Atom text and attributes round-trip special characters; IDs and links use absolute URLs', () => {
  const entries = collectEntries([{
    title: '<title> & "引号"\u0001', path: 'post?a=1&b=2', date: published,
    description: 'x &lt; y &amp; z', tags: [{ name: '"&<' }], categories: [{ name: '设计 & 编程' }]
  }], urlFor);
  const xml = renderAtom(entries, site);
  assert.doesNotMatch(xml, /\u0001|&(?!amp;|lt;|gt;|quot;|apos;)/);
  const $ = load(xml, { xml: true });
  assert.equal($('feed').attr('xmlns'), 'http://www.w3.org/2005/Atom');
  assert.equal($('feed > id').text(), site.feedUrl);
  assert.equal($('feed > title').text(), site.title);
  assert.equal($('feed > author > name').text(), site.author);
  assert.equal($('feed > link[rel=self]').attr('href'), site.feedUrl);
  assert.equal($('feed > updated').text(), published);
  assert.equal($('entry > id').text(), 'https://example.org/blog/post?a=1&b=2');
  assert.equal($('entry > link[rel=alternate]').attr('href'), 'https://example.org/blog/post?a=1&b=2');
  assert.equal($('entry > title').text(), '<title> & "引号"');
  assert.equal($('entry > published').text(), published);
  assert.equal($('entry > updated').text(), published);
  assert.equal($('entry > summary').text(), 'x < y & z');
  assert.deepEqual($('entry > category').map((_, el) => $(el).attr('term')).get().sort(), ['"&<', '设计 & 编程']);
});

test('an empty site still produces a deterministic Atom feed and an empty index', () => {
  const $ = load(renderAtom([], site), { xml: true });
  assert.equal($('feed > id').text(), site.feedUrl);
  assert.equal($('feed > updated').text(), epoch);
  assert.equal($('entry').length, 0);
  assert.equal(renderSearchIndex([]), '[]');
});

test('the registered generator respects the root, modification time and search switch', () => {
  let generate;
  const hexo = {
    config: { ...site, url: 'https://example.org', root: '/blog/' },
    theme: { config: { search: { enable: true } } },
    render: {
      renderSync({ text, engine }) {
        assert.equal(engine, 'markdown');
        return text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
          .replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2">$1</a>');
      }
    },
    extend: {
      generator: { register(name, fn) { if (name === 'rss-search') generate = fn; } },
      helper: {
        get(name) {
          if (name === 'url_for') return function (path) { return this.config.root + path.replace(/^\//, ''); };
        }
      }
    }
  };
  globalThis.hexo = hexo;
  try {
    require('../scripts/rss-search-generator');
    const updated = '2026-12-30T12:00:00.000Z';
    const description = '**简介** [文档](https://example.org/docs)。';
    const locals = { posts: { data: [
      { path: 'note', date: published, updated, description }, { hidden: true, path: 'private' }
    ] } };
    const routes = generate(locals);
    assert.deepEqual(routes.map(route => route.path), ['atom.xml', 'search-index.json']);
    assert.ok(routes.every(route => !('layout' in route)));
    const $ = load(routes[0].data, { xml: true });
    const entries = JSON.parse(routes[1].data);
    assert.deepEqual({
      home: $('feed > link[rel=alternate]').attr('href'),
      atomSummary: $('entry > summary').text(),
      indexSummary: entries[0].summary
    }, { home: 'https://example.org/blog/', atomSummary: '简介 文档。', indexSummary: '简介 文档。' });
    assert.equal($('feed > link[rel=self]').attr('href'), 'https://example.org/blog/atom.xml');
    assert.equal($('entry > id').text(), 'https://example.org/blog/note');
    assert.equal($('entry > published').text(), published);
    assert.equal($('entry > updated').text(), updated);
    assert.equal($('feed > updated').text(), updated);
    assert.deepEqual(entries.map(entry => entry.url), ['/blog/note']);
    hexo.theme.config.search.enable = false;
    assert.deepEqual(generate(locals), [routes[0]]);
  } finally {
    delete globalThis.hexo;
  }
});

// A clean checkout can run the unit tests alone. CI must never skip a missing build.
const project = join(__dirname, '..');
const publicDir = join(project, 'public');
const verifySite = process.env.REQUIRE_SITE_OUTPUT === '1' || existsSync(publicDir);
const artifactTest = verifySite ? test : test.skip;
const { home, searchEnabled } = verifySite ? siteSettings() : {};

function siteSettings() {
  // Parse YAML as a front-matter block using the site's existing parser.
  const yaml = file => parse(`${readFileSync(join(project, file), 'utf8')}\n---\n`);
  const config = yaml('_config.yml');
  const theme = yaml(`themes/${config.theme}/_config.yml`);
  const override = `_config.${config.theme}.yml`;
  const alternate = existsSync(join(project, override)) ? yaml(override) : {};
  const root = config.root || new URL(config.url).pathname;
  return {
    home: new URL(root.replace(/\/?$/, '/'), config.url),
    searchEnabled: config.theme_config?.search?.enable ?? alternate.search?.enable ?? theme.search.enable
  };
}

function publicPostCount() {
  // The archive also lists protected posts. Count only public Markdown sources.
  const posts = join(project, 'source', '_posts');
  return readdirSync(posts, { recursive: true })
    .filter(file => /\.(md|markdown)$/i.test(file))
    .filter(file => isPublicPost(parse(readFileSync(join(posts, file), 'utf8')))).length;
}

function artifact(path) {
  const file = join(publicDir, path);
  assert.ok(existsSync(file), `Missing generated public/${path}`);
  return readFileSync(file, 'utf8');
}

for (const path of ['atom.xml', 'search']) {
  artifactTest(`homepage navigation respects the configured ${path} destination`, () => {
    const $ = load(artifact('index.html'));
    const links = $('nav a[href]').filter((_, el) => {
      const url = new URL($(el).attr('href'), home);
      const pathname = path === 'search' ? url.pathname.replace(/\/(?:index\.html)?$/, '') : url.pathname;
      return url.origin === home.origin && pathname === home.pathname + path;
    });
    if (path === 'search' && !searchEnabled) return assert.equal(links.length, 0);
    assert.equal(links.length, 1, `Expected one ${path} link in navigation`);
    assert.ok(links.attr('aria-label')?.trim() || links.text().trim(), `Missing ${path} link name`);
  });
}

artifactTest('pages advertise exactly one Atom feed in the document head', () => {
  for (const path of ['index.html', 'search/index.html', 'archives/index.html']) {
    const $ = load(artifact(path));
    const links = $('head link[rel~=alternate][type="application/atom+xml"]');
    assert.equal(links.length, 1, `Expected one Atom alternate in ${path}`);
    assert.equal(links.attr('href'), `${home.pathname}atom.xml`);
  }
});

artifactTest('search page exposes accessible controls and an index URL only when enabled', () => {
  const $ = load(artifact('search/index.html'));
  assert.equal(existsSync(join(publicDir, 'search-index.json')), searchEnabled);
  if (!searchEnabled) {
    assert.equal($('[data-search-index], main input[type=search]').length, 0);
    return;
  }
  const form = $('main [data-search-index]');
  assert.equal(form.attr('data-search-index'), `${home.pathname}search-index.json`);
  const input = form.find('input[type=search]');
  assert.equal(input.length, 1);
  assert.ok(input.attr('id'));
  assert.ok(form.find(`label[for="${input.attr('id')}"]`).text().trim());
  assert.equal(input.attr('v-model'), 'searchQuery');
  const clear = form.find('button').filter((_, el) => $(el).attr('@click') === 'clearSiteSearch');
  assert.match(clear.attr('aria-label') || clear.text(), /清空/);
  const status = form.find('[role=status][aria-live=polite]');
  assert.equal(status.attr('v-text'), 'searchStatus');
  const results = form.find('#search-results');
  assert.equal(results.attr(':aria-busy'), 'searchLoading');
  assert.match(results.find('a').attr(':href') || '', /\.url$/);
  assert.ok(results.find('[v-text$=".title"]').length);
  assert.ok(results.find('[v-text$=".summary"]').length);
  assert.match(status.attr(':class') || '', /\bsearchError\b/);
  assert.equal(input.attr('aria-controls'), results.attr('id'));
  assert.equal(form.find('[v-html]').length, 0);
});

artifactTest('Atom and the enabled search index link to exactly the public articles', () => {
  const xml = artifact('atom.xml');
  const json = searchEnabled ? artifact('search-index.json') : '[]';
  const privateMarkers = /private-(?:title|excerpt|password|key|body|description|path)|data-encrypted=/;
  assert.doesNotMatch(xml, privateMarkers);
  assert.doesNotMatch(json, privateMarkers);
  const $ = load(xml, { xml: true });
  const feed = `${home.href}atom.xml`;
  assert.equal($('feed').attr('xmlns'), 'http://www.w3.org/2005/Atom');
  assert.equal($('feed > link[rel=alternate]').attr('href'), home.href);
  assert.equal($('feed > id').text(), feed);
  assert.equal($('feed > link[rel=self]').attr('href'), feed);

  const archive = load(artifact('archives/index.html'));
  const urls = new Set(archive('.archive-row h3 a').map((_, el) => archive(el).attr('href')).get());
  const entries = $('feed > entry');
  const index = JSON.parse(json);
  assert.equal(entries.length, publicPostCount());
  if (searchEnabled) assert.equal(index.length, entries.length);

  for (const [i, element] of entries.get().entries()) {
    const entry = $(element);
    const href = entry.find('link[rel=alternate]').attr('href');
    const url = new URL(href);
    assert.equal(href, home.origin + url.pathname);
    assert.ok(url.pathname.startsWith(home.pathname));
    assert.ok(urls.delete(url.pathname), `Missing or duplicate archive link: ${url.pathname}`);
    assert.equal(entry.find('id').text(), href);
    const title = entry.find('title').text();
    if (searchEnabled) {
      const post = index[i];
      assert.deepEqual(Object.keys(post).sort(), ['categories', 'date', 'summary', 'tags', 'title', 'url']);
      assert.equal(post.url, url.pathname);
      assert.equal(post.title, title);
      assert.equal(post.summary, entry.find('summary').text());
      assert.equal(post.date, entry.find('published').text());
      assert.deepEqual(entry.find('category').map((_, el) => $(el).attr('term')).get(),
        [...post.categories, ...post.tags]);
    }

    // Hexo's trailing_html:false hides the suffix in URLs, not in the output tree.
    const path = decodeURIComponent(url.pathname.slice(home.pathname.length));
    assert.match(path, /^\d{4}\/\d{4}\/[^/\\]+$/);
    const article = load(artifact(path.endsWith('.html') ? path : `${path}.html`));
    assert.equal(article('article h1').first().text().trim() || '未命名文章', title.trim(), href);
    assert.equal(article('article [data-encrypted]').length, 0, href);
  }
});
