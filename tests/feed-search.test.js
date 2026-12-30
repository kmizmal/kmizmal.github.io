'use strict';

const { test } = require(process.versions.bun ? 'bun:test' : 'node:test');
const assert = require('node:assert/strict');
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
    config: { ...site, root: '/blog/' }, theme: { config: { search: { enable: true } } },
    extend: {
      generator: { register(name, fn) { if (name === 'rss-search') generate = fn; } },
      helper: { get(name) { if (name === 'url_for') return function (path) { return this.config.root + path; }; } }
    }
  };
  globalThis.hexo = hexo;
  try {
    require('../scripts/rss-search-generator');
    const updated = '2026-12-30T12:00:00.000Z';
    const locals = { posts: { data: [{ path: 'note', date: published, updated }, { hidden: true, path: 'private' }] } };
    const routes = generate(locals);
    assert.deepEqual(routes.map(route => route.path), ['atom.xml', 'search-index.json']);
    assert.ok(routes.every(route => !('layout' in route)));
    const $ = load(routes[0].data, { xml: true });
    assert.equal($('feed > link[rel=self]').attr('href'), 'https://example.org/blog/atom.xml');
    assert.equal($('entry > id').text(), 'https://example.org/blog/note');
    assert.equal($('entry > published').text(), published);
    assert.equal($('entry > updated').text(), updated);
    assert.equal($('feed > updated').text(), updated);
    assert.deepEqual(JSON.parse(routes[1].data).map(entry => entry.url), ['/blog/note']);
    hexo.theme.config.search.enable = false;
    assert.deepEqual(generate(locals), [routes[0]]);
  } finally {
    delete globalThis.hexo;
  }
});
