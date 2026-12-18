const $ = id => document.getElementById(id);
const foot = 'نمونه‌کارهای پا';
const comparison = 'قبل و بعد پدیکور و درمان';
const response = await fetch('content.json');
if (!response.ok) throw new Error('Could not load site content');
const initial = await response.json();
let data = structuredClone(initial);
let category = '';
let season = 0;

function el(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function choice(label, active, action) {
  const button = el('button', '', label);
  button.type = 'button';
  button.setAttribute('aria-pressed', String(active));
  button.onclick = () => {
    action();
    const activeButton = button.parentElement?.querySelector('[aria-pressed="true"]');
    if (activeButton) activeButton.focus();
  };
  return button;
}

function safeUrl(value, allowContact = false) {
  if (!value?.trim()) return '';
  try {
    const url = new URL(value, location.href);
    const protocols = allowContact ? ['https:', 'mailto:', 'tel:'] : ['https:', 'http:'];
    return protocols.includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

function renderGallery(restoreFocus = false) {
  if (!data.categories.includes(category)) category = '';
  const filters = ['' , ...data.categories].map(name => choice(name || 'همه', name === category, () => {
    category = name;
    renderGallery(true);
  }));
  $('filters').replaceChildren(...filters);
  if (restoreFocus) $('filters').querySelector('[aria-pressed="true"]')?.focus();
  const cards = data.gallery.filter(item => !category || item.category === category).map(photoCard);
  const empty = category === comparison ? 'عکس‌های قبل و بعد پدیکور و درمان به‌زودی اضافه می‌شن.' : category === foot ? 'نمونه‌کارهای پا به‌زودی اضافه می‌شن.' : 'هنوز نمونه‌کاری در این دسته اضافه نشده.';
  $('gallery').replaceChildren(...(cards.length ? cards : [el('p', 'empty', empty)]));
}

function photoCard(item) {
  const card = el('article', 'tile');
  const photos = item.before
    ? [['قبل', item.before], ['بعد', item.image]]
    : [['', item.image]];
  const images = el('div', item.before ? 'photo-pair' : '');
  if (item.before) card.classList.add('comparison-tile');
  for (const [stage, url] of photos) {
    const button = el('button');
    const title = stage ? item.title + '، ' + stage : item.title;
    button.setAttribute('aria-label', 'نمای بزرگ ' + title);
    const image = el('img');
    image.loading = 'lazy';
    image.alt = title;
    image.src = safeUrl(url);
    button.append(image);
    if (stage) button.append(el('span', 'photo-stage', stage));
    button.onclick = () => {
      const dialog = $('photo');
      dialog.querySelector('img').src = image.src;
      dialog.querySelector('img').alt = title;
      dialog.querySelector('p').textContent = title;
      dialog.showModal();
    };
    images.append(button);
  }
  card.append(images, el('h3', '', item.title));
  if (item.category || item.credit) card.append(el('p', '', item.category || item.credit));
  return card;
}

function renderPalette(restoreFocus = false) {
  if (season >= data.seasons.length) season = 0;
  $('seasons').replaceChildren(...data.seasons.map((item, index) => choice(item.name, index === season, () => {
    season = index;
    renderPalette(true);
  })));
  if (restoreFocus) $('seasons').querySelector('[aria-pressed="true"]')?.focus();
  const colors = data.seasons[season]?.colors ?? [];
  $('swatches').replaceChildren(...colors.map(color => {
    const swatch = el('article', 'swatch');
    const sample = el('div', 'swatch-color');
    sample.style.backgroundColor = color.hex;
    const code = el('small', '', color.hex.toUpperCase());
    code.dir = 'ltr';
    swatch.append(sample, el('p', '', color.name), code);
    return swatch;
  }));
}

function render() {
  renderGallery();
  const ideas = data.ideas.map(photoCard);
  $('idea-gallery').replaceChildren(...(ideas.length ? ideas : [el('p', 'empty idea-empty', 'طرح‌های منتخب به‌زودی اضافه می‌شن.')]));
  renderPalette();
  $('service-list').replaceChildren(...data.services.map(item => {
    const row = el('article', 'service');
    row.append(el('h3', '', item.title), el('p', '', item.description));
    return row;
  }));
  $('videos').replaceChildren(...data.videos.map(item => {
    const row = el('article');
    const video = el('video');
    video.src = safeUrl(item.url);
    video.controls = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.setAttribute('aria-label', item.title);
    if (safeUrl(item.poster)) video.poster = safeUrl(item.poster);
    row.append(video, el('h3', '', item.title));
    return row;
  }));
  if (!data.videos.length) {
    const empty = el('p', 'video-empty');
    const icon = el('span', 'play', '▷');
    icon.setAttribute('aria-hidden', 'true');
    empty.append(icon, 'ویدیوهای مراحل مانیکور به‌زودی اضافه می‌شن.');
    $('videos').append(empty);
  }
  const url = safeUrl(data.contact.url, true);
  $('contact-note').textContent = url ? 'برای هماهنگی وقت از لینک زیر استفاده کن.' : 'لینک تماس و رزرو به‌زودی اضافه می‌شه.';
  const details = $('contact-details');
  details.replaceChildren();
  if (data.contact.address) details.append(el('p', '', data.contact.address));
  if (data.contact.phone) {
    const phone = el('bdi', '', data.contact.phone);
    phone.dir = 'ltr';
    details.append(phone);
  }
  $('contact-actions').replaceChildren();
  if (url) {
    const link = el('a', 'outline', data.contact.label || 'تماس و رزرو');
    link.href = url;
    $('contact-actions').append(link);
  }
}

render();
if ($('edit')) {
  const {initEditor} = await import('/owner/editor.js');
  initEditor({initial, el, choice, safeUrl, comparison, render: value => {
    data = value;
    render();
  }});
}
