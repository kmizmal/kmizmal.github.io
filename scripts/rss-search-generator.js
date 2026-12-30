'use strict';

const { isPublicPost, collectEntries, renderAtom, renderSearchIndex } = require('./rss-search-data');

hexo.extend.generator.register('rss-search', function (locals) {
  const { config } = hexo;
  const urlFor = hexo.extend.helper.get('url_for').bind(hexo);
  const renderMarkdown = text => hexo.render.renderSync({ text, engine: 'markdown' });
  const posts = locals.posts.data;
  const entries = collectEntries(posts, urlFor, renderMarkdown);
  // Modification dates are Atom metadata, not part of the public search schema.
  const updatedByUrl = new Map(posts.filter(isPublicPost).map(post => [urlFor(post.path), post.updated]));
  const feed = renderAtom(entries, {
    title: config.title, author: config.author, url: new URL(urlFor('/'), config.url).href,
    feedUrl: new URL(urlFor('atom.xml'), config.url).href, updatedByUrl
  });
  const routes = [{ path: 'atom.xml', data: feed }];
  if (hexo.theme.config.search?.enable !== false) {
    routes.push({ path: 'search-index.json', data: renderSearchIndex(entries) });
  }
  return routes;
});
