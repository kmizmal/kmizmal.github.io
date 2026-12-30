'use strict';

const { load } = require('cheerio');
const sentences = new Intl.Segmenter('zh', { granularity: 'sentence' });
const epoch = '1970-01-01T00:00:00.000Z';

function isPublicPost(post) {
  // ParticleX treats even an empty secret as a protected post.
  return !post.draft && post.layout !== 'draft' && post.published !== false && !post.hidden &&
    post.secret === undefined && !post.encrypted && !post.password;
}

function plainText(html, firstParagraph = false) {
  if (typeof html !== 'string' || !html.trim()) return '';
  const $ = load(html, {}, false);
  $('script, style, template, pre, noscript').remove();
  $('br, p, li, h1, h2, h3, h4, h5, h6').after(' ');
  const normalize = text => text.replace(/\s+/g, ' ').trim();
  if (!firstParagraph) return normalize($.root().text());
  for (const paragraph of $('p')) {
    const text = normalize($(paragraph).text());
    if (text) return text;
  }
  return '';
}

function summaryFor(post, renderMarkdown = text => text) {
  const description = typeof post.description === 'string' && post.description.trim();
  const text = (description && plainText(renderMarkdown(description))) ||
    plainText(post.excerpt) || plainText(post.content, true);
  const [first] = sentences.segment(text);
  return Array.from(first?.segment.trim() || '').slice(0, 100).join('');
}

function isoDate(value, fallback = epoch) {
  const date = new Date(value ?? NaN);
  return Number.isFinite(date.getTime()) ? date.toISOString() : fallback;
}

function names(terms) {
  return Array.from(terms?.data || terms || [], term => typeof term === 'string' ? term : term.name).filter(Boolean);
}

function displayTitle(title) {
  if (typeof title === 'string' && title.trim()) return title;
  return Number.isFinite(title) ? String(title) : '未命名文章';
}

function collectEntries(posts, urlFor, renderMarkdown) {
  return posts.filter(isPublicPost).map(post => ({
    url: urlFor(post.path),
    title: displayTitle(post.title),
    summary: summaryFor(post, renderMarkdown),
    tags: names(post.tags),
    categories: names(post.categories),
    date: isoDate(post.date)
  })).sort((a, b) => b.date.localeCompare(a.date) || a.url.localeCompare(b.url, 'en'));
}

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
function xml(value) {
  // XML 1.0 cannot represent certain control characters, even as character references.
  return String(value).replace(/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/[&<>"']/g, char => entities[char]);
}

function renderAtom(entries, { title, author, url, feedUrl, updatedByUrl }) {
  let latest;
  const items = entries.map(entry => {
    const href = xml(new URL(entry.url, url).href);
    const updated = isoDate(updatedByUrl?.get(entry.url), entry.date);
    if (!latest || updated > latest) latest = updated;
    const terms = [...entry.categories, ...entry.tags].map(term => `<category term="${xml(term)}"/>`);
    return `  <entry>
    <id>${href}</id>
    <title>${xml(entry.title)}</title>
    <link rel="alternate" href="${href}"/>
    <published>${entry.date}</published>
    <updated>${updated}</updated>
    <summary type="text">${xml(entry.summary)}</summary>
    ${terms.join('\n    ')}
  </entry>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${xml(feedUrl)}</id>
  <title>${xml(title)}</title>
  <updated>${latest || epoch}</updated>
  <author><name>${xml(author || title)}</name></author>
  <link rel="self" href="${xml(feedUrl)}"/>
  <link rel="alternate" href="${xml(url)}"/>
${items.join('\n')}
</feed>\n`;
}

function renderSearchIndex(entries) {
  return JSON.stringify(entries);
}

module.exports = { isPublicPost, summaryFor, collectEntries, renderAtom, renderSearchIndex };
