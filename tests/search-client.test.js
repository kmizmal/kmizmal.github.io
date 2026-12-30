'use strict';

const { test } = require(process.versions.bun ? 'bun:test' : 'node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const main = readFileSync(require.resolve('../themes/particlex/source/js/main.js'), 'utf8');
const index = '/blog/search-index.json';

// Run the theme's real setup and mount hooks without a browser or a CDN dependency.
function mount(data, path = index, ok = true) {
  let state;
  const hooks = [], requests = [];
  const Vue = {
    createApp: ({ setup }) => ({ mount() { state = setup(); } }),
    ref: value => ({ value }), computed: get => ({ get value() { return get(); } }),
    onMounted: hook => hooks.push(hook), watch() {}, onBeforeUnmount() {}
  };
  const document = {
    documentElement: {}, addEventListener() {}, querySelector: () => null,
    getElementById: id => id === 'menu' ? document : null
  };
  const input = {
    closest: selector => selector === '[data-search-index]' && path ? { dataset: { searchIndex: path } } : null,
    focus() { document.activeElement = input; }
  };
  const fetch = async url => {
    requests.push(String(url));
    return { ok, json: async () => data };
  };
  const location = new URL('https://example.org/blog/search/');
  runInNewContext(main, { Vue, window: { Vue, addEventListener() {} }, document, location, fetch, URL, AbortController });
  if (state.siteSearchInput && path !== null) state.siteSearchInput.value = input;
  const ready = Promise.all(hooks.map(hook => hook()));
  return { state, requests, ready, input, document };
}

test('only an enabled search page requests the index and announces loading', async () => {
  const { state, requests, ready } = mount([]);
  assert.deepEqual(requests, [index]);
  assert.equal(state.searchLoading.value, true);
  assert.match(state.searchStatus.value, /加载/);
  await ready;
  assert.equal(state.searchLoading.value, false);
  assert.equal(state.searchError.value, false);
  assert.match(state.searchStatus.value, /输入/);
  for (const path of [null, '']) {
    const page = mount([], path);
    await page.ready;
    assert.deepEqual(page.requests, []);
  }
});

test('HTTP failure and invalid index data leave a readable error rather than no matches', async () => {
  for (const page of [mount([], index, false), mount({})]) {
    await page.ready;
    assert.equal(page.state.searchError?.value, true);
    assert.equal(page.state.searchLoading.value, false);
    assert.match(page.state.searchStatus.value, /失败|无法/);
  }
});

const post = {
  url: '/blog/2026/1230/url-only.html', title: 'Vue 3', summary: '前端 开发',
  tags: ['JS', '模 板'], categories: ['代码', '技 术'], date: '2026-12-30T01:00:00.000Z'
};

test('only title, summary, individual tags and categories match, ignoring whitespace and case', async () => {
  const { state, ready } = mount([post]);
  await ready;
  assert.equal(state.searchResults?.value.length, 0);
  for (const query of [' V uE3 ', '前 端开发', '模\t板', '技术']) {
    state.searchQuery.value = query;
    assert.deepEqual(Array.from(state.searchResults.value), [post], query);
  }
  for (const query of ['url-only', '2026', '3前端', 'JS模板']) {
    state.searchQuery.value = query;
    assert.equal(state.searchResults.value.length, 0, query);
    assert.match(state.searchStatus.value, /未找到|没有/);
  }
});

test('keeps index order, counts matches and clears back to the input without reloading or changing archives', async () => {
  const second = { ...post, url: '/blog/second/', title: 'A Vue note' };
  const { state, requests, ready, input, document } = mount([post, second]);
  await ready;
  assert.equal(state.searchQuery?.value, '');
  state.rawSearch.value = 'archive';
  state.searchQuery.value = '\u3000 ';
  assert.match(state.searchStatus.value, /输入/);
  assert.equal(state.searchResults.value.length, 0);
  state.searchQuery.value = 'vue';
  assert.deepEqual(Array.from(state.searchResults.value), [post, second]);
  assert.match(state.searchStatus.value, /2/);
  state.clearSiteSearch();
  assert.equal(state.searchQuery.value, '');
  assert.equal(state.searchResults.value.length, 0);
  assert.equal(document.activeElement, input);
  assert.equal(state.rawSearch.value, 'archive');
  assert.deepEqual(requests, [index]);
});

test('only generated paths within the site root are linked; malformed records are ignored', async () => {
  const invalid = [
    'javascript:void(0)', 'blob:https://example.org/id', 'https://elsewhere.test/post',
    '//elsewhere.test/post', '/\\elsewhere.test/post', '/blog/post?x', '/blog/post#x'
  ];
  for (const path of [index, '/search-index.json']) {
    const paths = path === index ? [...invalid, '/blog/', '/other/', '/blog/../other/'] : [...invalid, '/'];
    const { state, ready } = mount([
      ...paths.map(url => ({ ...post, url })), { ...post, date: 'invalid' }, { ...post, tags: 'JS' }, post
    ], path);
    await ready;
    state.searchQuery.value = 'vue';
    assert.deepEqual(Array.from(state.searchResults.value, item => item.url), [post.url]);
  }
});

test('does not fetch a cross-origin or non-HTTP index', async () => {
  for (const path of ['https://elsewhere.test/index', 'blob:https://example.org/id']) {
    const page = mount([], path);
    await page.ready;
    assert.deepEqual(page.requests, []);
    assert.equal(page.state.searchError.value, true);
  }
});
