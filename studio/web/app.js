'use strict';

const $ = id => document.getElementById(id);
const segment = encodeURIComponent;
const frame = document.querySelector('iframe');
const fields = ['title', 'slug', 'date', 'status', 'excerpt', 'cover', 'cover_alt', 'body'];
const theme = () => document.documentElement.dataset.theme;
const utc = date => date.toISOString().slice(0, 19) + 'Z';
const slugify = text => text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 80).replace(/^-|-$/g, '');
let posts = [], current, tags = [], files = [], gallery = [], filter = '', baseline, manualSlug;
let git, busy = false, toastTimer, previewTimer, previewController, mediaVersion = 0;
const dirty = () => baseline && baseline !== JSON.stringify(input());
const route = () => current ? '#post/' + segment(current.slug) : '#new';
const mediaPath = () => '/api/media/' + segment(current.slug);

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(text, action, className) {
  const node = element('button', text, className);
  node.onclick = action;
  return node;
}

function toast(message) {
  clearTimeout(toastTimer);
  (document.querySelector('dialog[open]') || document.body).append($('toast'));
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => $('toast').hidden = true, 5500);
}

async function api(path, method = 'GET', body) {
  const options = { method };
  if (body instanceof File) {
    options.headers = { 'Content-Type': body.type };
    options.body = body;
  } else if (body !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(body);
  }
  if (path === '/api/preview') options.signal = previewController.signal;
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error.message), data.error);
  return data;
}

// Serialize local edits with saves, uploads, and publication.
async function mutate(task) {
  if (busy || (current?.legacy && task !== build)) return;
  const focused = document.activeElement;
  busy = true;
  const surfaces = document.querySelectorAll('main, aside, dialog[open]');
  surfaces.forEach(node => node.inert = true);
  try {
    return await task();
  } catch (error) {
    toast(error.message);
    if (error.field && $(error.field)) {
      if (!document.querySelector('dialog[open]') && $('details').contains($(error.field))) $('details').showModal();
      requestAnimationFrame(() => $(error.field).focus());
    }
  } finally {
    surfaces.forEach(node => node.inert = false);
    busy = false;
    if (focused === $('body') || focused === $('title')) focused.focus();
    update();
    refreshGit();
  }
}

function input() {
  const post = Object.fromEntries(fields.map(key => [key, $(key).value]));
  post.tags = [...new Set([...tags, ...pendingTags()])];
  const when = $('publish_at').value;
  post.publish_at = when ? utc(new Date(when)) : null;
  return post;
}

function effective(post) {
  return post.publish_at || post.date + 'T00:00:00Z';
}

function state(post) {
  if (post.status === 'draft') return 'draft';
  return Date.parse(effective(post)) > Date.now() ? 'scheduled' : 'published';
}

function badge(node, value) {
  node.dataset.state = value;
  node.textContent = value;
}

function drawList() {
  const query = $('search').value.trim().toLowerCase();
  const selected = $('tagFilter').value;
  const options = [...new Set(posts.flatMap(post => post.tags))].sort();
  $('tagFilter').replaceChildren(new Option('All tags', ''), ...options.map(tag => new Option(tag, tag)));
  if (options.includes(selected)) $('tagFilter').value = selected;
  for (const tab of $('filters').children) tab.ariaPressed = String(tab.dataset.filter === filter);
  $('list').replaceChildren();
  for (const post of posts) {
    if (filter && post.state !== filter || $('tagFilter').value && !post.tags.includes($('tagFilter').value)) continue;
    if (![post.title, post.slug, post.body, post.excerpt, ...post.tags].join(' ').toLowerCase().includes(query)) continue;
    const item = button('', () => navigate(post), 'post');
    item.ariaCurrent = String(current?.slug === post.slug);
    const mark = element('span');
    badge(mark, post.state);
    item.append(element('strong', post.title), mark,
      element('span', post.date + ' · ' + post.reading_minutes + ' min' + (post.legacy ? ' · Legacy' : '')));
    $('list').append(item);
  }
  if (!$('list').childElementCount) $('list').append(element('p', posts.length ? 'No matching posts.' : 'Your posts will appear here.'));
}

function navigate(post, fromHash = false) {
  $('library').classList.remove('open');
  if (busy || dirty() && !confirm('Discard unsaved changes?')) {
    history.replaceState(null, '', route());
    return;
  }
  if (fromHash && !post && location.hash.startsWith('#post/')) toast('Post not found.');
  current = post;
  if (fromHash || location.hash === route()) history.replaceState(null, '', route());
  else history.pushState(null, '', route());
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  manualSlug = Boolean(post);
  const defaults = { date: utc(new Date()).slice(0, 10), status: 'draft' };
  for (const key of fields) $(key).value = post?.[key] ?? defaults[key] ?? '';
  const when = post?.publish_at && new Date(post.publish_at);
  $('publish_at').value = when ? utc(new Date(+when - when.getTimezoneOffset() * 60000)).slice(0, 19) : '';
  tags = [...(post?.tags || [])];
  $('tags').value = '';
  drawTags();
  $('slug').readOnly = Boolean(post);
  $('slugHint').textContent = post ? 'Fixed after the first save.' : 'Use lowercase words separated by hyphens. Fixed after saving.';
  $('deletePost').disabled = !post;
  const legacy = Boolean(post?.legacy);
  $('legacy').hidden = !legacy;
  $('title').readOnly = $('body').readOnly = legacy;
  $('details').querySelector('fieldset').disabled = legacy;
  $('toolbar').hidden = legacy;
  for (const id of ['save', 'publish', 'mediaButton']) $(id).disabled = legacy;
  $('body').scrollTop = 0;
  files = [];
  gallery = [];
  drawMedia(post?.cover || '');
  baseline = JSON.stringify(input());
  drawList();
  update();
  loadMedia();
  if (!post) $('title').focus();
  if (legacy) view('editor');
}

function openHash() {
  navigate(posts.find(post => '#post/' + segment(post.slug) === location.hash), true);
}

function update() {
  const post = input();
  badge($('badge'), state(post));
  $('dateLabel').textContent = post.publish_at ? new Date(post.publish_at).toLocaleString() : post.date;
  $('saveState').textContent = busy ? 'Working…' : dirty() ? 'Unsaved changes' : current ? 'Saved locally' : 'New post';
  const words = post.body.match(/\S+/g)?.length || 0;
  $('count').textContent = words + (words === 1 ? ' word' : ' words') + ' · ' + Math.max(1, Math.ceil(words / 200)) + ' min read';
  showGit();
  preview();
}

function showGit() {
  if (!git) return;
  const label = [git.branch, git.dirty ? 'Uncommitted changes' : 'Clean'];
  if (dirty()) label.push('1 unsaved');
  if (!git.identity_ok) label.push('Set Git author');
  $('git').textContent = label.join(' · ');
  $('git').classList.toggle('clean', !git.dirty && git.identity_ok && !dirty());
  $('git').title = 'Refresh Git · Ahead ' + (git.ahead ?? '?') + ' · Behind ' + (git.behind ?? '?');
  $('repo').textContent = !git.identity_ok ? 'Configure Git user.name and user.email before publishing.' :
    git.branch !== 'main' ? 'Publishing requires main. Current branch is ' + git.branch + '.' : 'Publishing to origin/main';
}

async function refreshGit() {
  try {
    git = (await api('/api/status')).git;
    showGit();
  } catch {
    git = null;
    $('git').textContent = 'Git unavailable · Retry';
    $('repo').textContent = 'Repository status unavailable.';
  }
}

async function save(post = input()) {
  if (current?.legacy) throw new Error('Legacy posts are read-only.');
  $('saveState').textContent = 'Saving…';
  const result = current ? await api('/api/posts/' + segment(current.slug), 'PUT', post)
    : await api('/api/posts', 'POST', post);
  current = result.post;
  posts = [current, ...posts.filter(p => p.slug !== current.slug)].sort((a, b) =>
    effective(b).localeCompare(effective(a)) || b.slug.localeCompare(a.slug));
  history.replaceState(null, '', route());
  $('status').value = current.status;
  $('slug').value = current.slug;
  $('slug').readOnly = true;
  $('slugHint').textContent = 'Fixed after the first save.';
  $('deletePost').disabled = false;
  tags = [...current.tags];
  $('tags').value = '';
  drawTags();
  baseline = JSON.stringify(input());
  drawList();
}

async function removePost() {
  if (!current || !confirm('Delete “' + current.title + '” locally and discard edits? Media and remote files will remain.')) return;
  await api('/api/posts/' + segment(current.slug), 'DELETE');
  posts = posts.filter(p => p.slug !== current.slug);
  $('details').close();
  baseline = null;
  current = null;
  toast('Deleted locally.');
  return true;
}

function pendingTags() {
  return $('tags').value.split(',').map(slugify).filter(Boolean);
}

function drawTags() {
  $('chips').replaceChildren(...tags.map(tag => button(tag + ' ×', () => {
    tags = tags.filter(t => t !== tag);
    drawTags();
    update();
  })));
}

function addTags() {
  tags = input().tags;
  $('tags').value = '';
  drawTags();
  update();
}

function preview() {
  clearTimeout(previewTimer);
  previewController?.abort();
  if ($('workspace').dataset.view === 'editor') return;
  const note = $('previewNote');
  const post = input();
  if (current?.legacy || !post.title.trim() || !post.slug) {
    note.hidden = false;
    note.textContent = current?.legacy ? 'Preview is unavailable for legacy posts.' : 'Add a title and slug to preview this post.';
    return;
  }
  previewTimer = setTimeout(async () => {
    previewController = new AbortController();
    try {
      const { html } = await api('/api/preview', 'POST', post);
      const page = new DOMParser().parseFromString(html, 'text/html');
      page.documentElement.dataset.theme = theme();
      frame.srcdoc = '<!doctype html>' + page.documentElement.outerHTML;
      note.hidden = true;
    } catch (error) {
      if (error.name !== 'AbortError') {
        note.hidden = false;
        note.textContent = error.message;
      }
    }
  }, 350);
}

function setTheme(value) {
  document.documentElement.dataset.theme = value;
  $('theme').textContent = value === 'dark' ? '☀' : '☾';
  preview();
}

function view(value) {
  $('workspace').dataset.view = value;
  $('widths').hidden = value === 'editor';
  for (const tab of $('views').children) tab.ariaPressed = String(tab.dataset.view === value);
  preview();
}

function insert(text, block = false) {
  const body = $('body');
  const start = body.selectionStart, end = body.selectionEnd;
  if (block) {
    if (start && body.value[start - 1] !== '\n') text = '\n' + text;
    text += '\n';
  }
  body.setRangeText(text, start, end, 'end');
  body.focus();
  update();
}

function youtube(text) {
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : 'https://' + text);
    const host = url.hostname.replace(/^(www|m|music)\./, '');
    const [, type, part] = url.pathname.split('/');
    const id = host === 'youtu.be' ? type :
      ['youtube.com', 'youtube-nocookie.com'].includes(host) &&
      (type === 'watch' ? url.searchParams.get('v') : ['embed', 'shorts', 'live', 'v'].includes(type) && part);
    if (id && /^[\w-]{11}$/.test(id)) return insert(':::youtube https://youtu.be/' + id, true);
  } catch { /* Invalid URL */ }
  toast('Paste a YouTube video link.');
}

function format(tool) {
  const body = $('body');
  const selected = body.value.slice(body.selectionStart, body.selectionEnd);
  const text = selected || 'Text';
  switch (tool) {
    case 'h2': return insert('## ' + (selected || 'Heading'), true);
    case 'h3': return insert('### ' + (selected || 'Heading'), true);
    case 'bold': return insert('**' + text + '**');
    case 'italic': return insert('*' + text + '*');
    case 'quote': return insert(text.replace(/^/gm, '> '), true);
    case 'link': {
      const url = prompt('Link URL', 'https://');
      if (url) insert('[' + (selected || 'Link') + '](' + url + ')');
      return;
    }
    case 'code': {
      const lang = prompt('Code language (optional)', '');
      if (lang !== null) insert('```' + lang.trim() + '\n' + (selected || 'code') + '\n```', true);
      return;
    }
    case 'callout': {
      const type = prompt('Callout type — info, tip, warn or note', 'note')?.trim().toLowerCase();
      if (!type) return;
      if (!['info', 'tip', 'warn', 'note'].includes(type)) return toast('Choose info, tip, warn or note.');
      return insert(':::callout ' + type + '\n' + text + '\n:::', true);
    }
    case 'gallery': return openMedia();
    case 'youtube': {
      const url = prompt('YouTube URL', selected);
      if (url) youtube(url.trim());
      return;
    }
    default: pick(tool);
  }
}

function markdown(file) {
  if (file.kind !== 'image') return ':::' + file.kind + ' ' + file.url;
  const alt = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').replace(/[\[\]]/g, '');
  return '![' + alt + '](' + file.url + ')';
}

function coverPreview() {
  const url = $('cover').value;
  $('coverPreview').hidden = !url;
  if (url) $('coverPreview').src = url;
  else $('coverPreview').removeAttribute('src');
}

function setCover(file) {
  $('media').close();
  $('cover').value = file.url;
  coverPreview();
  if (!$('details').open) $('details').showModal();
  requestAnimationFrame(() => $('cover_alt').focus());
  update();
}

function drawMedia(cover = $('cover').value) {
  const images = files.filter(file => file.kind === 'image');
  $('cover').replaceChildren(new Option('No cover', ''), ...images.map(file => new Option(file.name, file.url)));
  if (cover && !images.some(file => file.url === cover)) $('cover').add(new Option(cover.split('/').pop(), cover));
  $('cover').value = cover;
  coverPreview();
  $('files').replaceChildren();
  if (!files.length) $('files').append(element('p', 'No media yet. Upload files or paste an image into the editor.'));
  $('insertGallery').textContent = 'Insert gallery (' + gallery.length + ')';
  $('insertGallery').disabled = !gallery.length;
  for (const file of files) {
    const card = element('article');
    const sample = element(file.kind === 'image' ? 'img' : file.kind);
    if (file.kind === 'image') {
      sample.alt = file.name;
      sample.loading = 'lazy';
    } else {
      sample.controls = true;
      sample.preload = 'metadata';
    }
    sample.src = file.url;
    const actions = element('div', null, 'actions');
    actions.append(button('Insert', () => {
      $('media').close();
      insert(markdown(file), true);
    }));
    if (file.kind === 'image') {
      const position = gallery.indexOf(file.url);
      actions.append(button('Set as Cover', () => setCover(file)),
        button(position < 0 ? 'Add to Gallery' : 'Remove #' + (position + 1), () => {
          if (position < 0) gallery.push(file.url);
          else gallery.splice(position, 1);
          drawMedia();
        }));
    }
    actions.append(button('Delete', () => mutate(async () => {
      if (input().cover === file.url || input().body.includes(file.url)) throw new Error('Remove the reference and save before deleting.');
      if (!confirm('Delete ' + file.name + ' from local storage?')) return;
      ++mediaVersion;
      await api(mediaPath() + '/' + segment(file.name), 'DELETE');
      files = files.filter(item => item.url !== file.url);
      gallery = gallery.filter(url => url !== file.url);
      drawMedia();
      toast('File deleted.');
    }), 'danger'));
    const size = Math.ceil(file.bytes / 1024).toLocaleString() + ' KiB';
    card.append(sample, element('p', file.name + ' · ' + size), actions);
    $('files').append(card);
  }
}

async function loadMedia() {
  const version = ++mediaVersion;
  if (!current || current.legacy) return;
  try {
    const result = await api(mediaPath());
    if (version !== mediaVersion) return;
    files = result.media;
    gallery = gallery.filter(url => files.some(file => file.url === url));
    drawMedia();
  } catch (error) {
    if (version === mediaVersion) toast(error.message);
  }
}

function openMedia() {
  $('media').showModal();
  loadMedia();
}

const types = {
  image: ['image/jpeg', 'image/png', 'image/webp'],
  video: ['video/mp4', 'video/webm'],
  audio: ['audio/mpeg', 'audio/ogg']
};

function pick(kind, cover = false) {
  const picker = $('picker');
  picker.value = '';
  picker.accept = (types[kind] || Object.values(types).flat()).join(',');
  picker.multiple = !cover;
  picker.onchange = () => upload([...picker.files], cover ? 'cover' : kind ? 'insert' : 'library');
  picker.click();
}

function upload(batch, destination = 'insert') {
  if (!batch.length) return;
  mutate(async () => {
    for (const file of batch) {
      const image = types.image.includes(file.type);
      if (!Object.values(types).flat().includes(file.type) || destination === 'cover' && !image)
        throw new Error('Unsupported file — ' + file.name);
      const cap = image ? 20 : 100;
      if (file.size > cap * 1024 ** 2) throw new Error(file.name + ' exceeds the ' + cap + ' MiB limit.');
    }
    if (batch.some(file => file.size > 10 * 1024 ** 2) &&
        !confirm('Files over 10 MiB increase upload time and repository size. Continue?')) return;
    if (!current || dirty()) await save();
    ++mediaVersion;
    for (const file of batch) {
      toast('Uploading ' + file.name + '…');
      const result = await api(mediaPath() + '?name=' + segment(file.name), 'POST', file);
      files.push(result.media);
      drawMedia();
      if (destination === 'insert') insert(markdown(result.media), true);
      if (destination === 'cover') setCover(result.media);
    }
    await loadMedia();
    toast('Upload complete.');
  });
}

async function build() {
  if (dirty() && !confirm('Rebuild from saved files only? Unsaved edits will stay in the editor.')) return;
  $('build').textContent = 'Rebuilding…';
  try {
    const result = await api('/api/build', 'POST', {});
    $('build').title = result.log;
    toast('Site rebuilt locally.');
  } finally {
    $('build').textContent = 'Rebuild Site';
  }
}

function openPublish() {
  if (current?.legacy || busy || document.querySelector('dialog[open]')) return;
  const post = input();
  const scheduled = state({ ...post, status: 'published' }) === 'scheduled';
  $('summary').textContent = 'Save “' + (post.title || 'Untitled post') + '” as published, sync with git pull --rebase, check and build the site, then commit and push this post and its media.';
  $('message').value = '';
  $('message').placeholder = 'Publish ' + post.slug;
  $('warning').textContent = scheduled ?
    'Scheduled for ' + new Date(effective(post)).toLocaleString() + '. The source and media will be public on GitHub immediately, before the post appears on the site.' :
    'The source and all media in this post’s folder will be public on GitHub.';
  $('push').textContent = scheduled ? 'Push scheduled post' : 'Publish and push';
  $('feedback').replaceChildren();
  $('proposal').hidden = false;
  $('release').showModal();
  refreshGit();
}

async function publish() {
  const feedback = $('feedback');
  try {
    $('proposal').hidden = true;
    feedback.textContent = 'Saving as published…';
    await save({ ...input(), status: 'published' });
    feedback.textContent = 'Saved locally. Waiting for Git sync, build, commit and push…';
    const payload = { slug: current.slug };
    if ($('message').value.trim()) payload.message = $('message').value.trim();
    const result = await api('/api/publish', 'POST', payload);
    feedback.textContent = 'Pushed ' + result.commit.slice(0, 9) + '. ' +
      (result.scheduled ? 'Source is public. The post can appear after its scheduled build.' : 'Deployment may still be running.') + '\n';
    const link = element('a', result.url);
    link.href = result.url;
    link.target = '_blank';
    link.rel = 'noopener';
    feedback.append(link);
  } catch (error) {
    $('proposal').hidden = false;
    feedback.textContent = (current?.status === 'published' ? 'Local status is published. ' : '') + error.message + (['conflict', 'git_failed'].includes(error.code) ?
      '\nCheck git status. If a rebase is active, resolve conflicts, stage the resolved files and run git rebase --continue, or use git rebase --abort. Review local and upstream changes before retrying.' : '');
  }
}

$('theme').onclick = () => {
  setTheme(theme() === 'dark' ? 'light' : 'dark');
  localStorage.setItem('theme', theme());
};
$('newPost').onclick = () => { navigate(); if (!current) view('editor'); };
$('postsButton').onclick = () => $('library').classList.add('open');
$('closeLibrary').onclick = () => $('library').classList.remove('open');
$('search').oninput = $('tagFilter').onchange = drawList;
for (const tab of $('filters').children) tab.onclick = () => {
  filter = tab.dataset.filter;
  drawList();
};
for (const tab of $('views').children) tab.onclick = () => view(tab.dataset.view);
for (const tab of $('widths').children) tab.onclick = () => {
  frame.classList.toggle('mobile', tab.dataset.width === 'mobile');
  for (const other of $('widths').children) other.ariaPressed = String(tab === other);
};
for (const tool of $('toolbar').children) tool.onclick = () => format(tool.dataset.tool);
for (const close of document.querySelectorAll('[data-close]')) close.onclick = () => close.closest('dialog').close();
for (const dialog of document.querySelectorAll('dialog')) dialog.oncancel = event => {
  if (busy) event.preventDefault();
};
$('detailsButton').onclick = () => $('details').showModal();
$('mediaButton').onclick = openMedia;
$('addFiles').onclick = () => pick();
$('uploadCover').onclick = () => pick('image', true);
$('insertGallery').onclick = () => {
  const lines = gallery.map(url => markdown(files.find(file => file.url === url)));
  $('media').close();
  insert(':::gallery\n' + lines.join('\n') + '\n:::', true);
  gallery = [];
  drawMedia();
};
$('tags').onblur = addTags;
$('tags').onkeydown = event => {
  if (event.key === 'Enter' || event.key === ',') {
    event.preventDefault();
    addTags();
  }
};
for (const key of [...fields, 'tags', 'publish_at']) $(key).oninput = () => {
  if (key === 'slug') manualSlug = Boolean($('slug').value);
  if (key === 'title' && !manualSlug && !current) $('slug').value = slugify($('title').value);
  if (key === 'cover') coverPreview();
  update();
};
$('body').ondragover = event => {
  if (event.dataTransfer.types.includes('Files')) {
    event.preventDefault();
    $('body').classList.add('drop');
  }
};
$('body').ondragleave = () => $('body').classList.remove('drop');
$('body').ondrop = event => {
  $('body').classList.remove('drop');
  if (!event.dataTransfer.files.length) return;
  event.preventDefault();
  upload([...event.dataTransfer.files]);
};
$('body').onpaste = event => {
  const images = [...event.clipboardData.files].filter(file => file.type.startsWith('image/'));
  if (!images.length) return;
  event.preventDefault();
  upload(images);
};
$('save').onclick = () => mutate(async () => { await save(); toast('Saved locally.'); });
$('deletePost').onclick = async () => {
  if (await mutate(removePost)) {
    navigate();
    view('editor');
  }
};
$('git').onclick = refreshGit;
$('build').onclick = () => mutate(build);
$('publish').onclick = openPublish;
$('push').onclick = () => mutate(publish);
window.onkeydown = event => {
  if (event.key === 'Escape') $('library').classList.remove('open');
  if (!(event.metaKey || event.ctrlKey)) return;
  if (event.key.toLowerCase() === 's') {
    event.preventDefault();
    if (!$('release').open) $('save').click();
  }
  if (event.shiftKey && event.key.toLowerCase() === 'p') {
    event.preventDefault();
    if (!busy) {
      $('details').close();
      $('media').close();
      openPublish();
    }
  }
};
window.onbeforeunload = event => {
  if (dirty() || busy) {
    event.preventDefault();
    event.returnValue = true;
  }
};
async function start() {
  setTheme(localStorage.getItem('theme') || (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light'));
  view('editor');
  refreshGit();
  document.querySelector('main').inert = $('library').inert = true;
  try {
    posts = (await api('/api/posts')).posts;
    window.onhashchange = openHash;
  } catch (error) {
    toast('Could not load posts. Reload to retry. ' + error.message);
  } finally {
    document.querySelector('main').inert = $('library').inert = false;
    openHash();
  }
}
start();
