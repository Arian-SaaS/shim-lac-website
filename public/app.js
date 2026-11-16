const $ = id => document.getElementById(id);
const key = 'shim-lac-content-v1';
const categoryUpdate = 'shim-lac-foot-categories-v1';
const foot = 'نمونه‌کارهای پا';
const comparison = 'قبل و بعد پدیکور و درمان';
const response = await fetch('content.json');
if (!response.ok) throw new Error('Could not load site content');
const initial = await response.json();
let data = structuredClone(initial);
try {
  const saved = JSON.parse(localStorage.getItem(key));
  if (saved && Object.keys(initial).filter(field => field !== "ideas").every(field => field in saved)) data = {...initial, ...saved, contact: {...initial.contact, ...saved.contact}};
  if (saved && !localStorage.getItem(categoryUpdate)) {
    data.categories = [...new Set([...data.categories, foot, comparison])];
  }
} catch {}
let category = '';
let season = 0;
let tab = 'gallery';
let draft;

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

const tabs = {gallery:'نمونه‌کارها', categories:'دسته‌بندی‌ها', ideas:'ایده‌ها و ترندها', services:'خدمات', seasons:'پالت‌ها', videos:'ویدیوها', contact:'تماس و رزرو'};
function field(label, value, onInput, options = {}) {
  const wrapper = el('label', '', label);
  const input = options.choices ? el('select') : el('input');
  if (options.choices) {
    for (const name of ['', ...options.choices]) {
      const option = el('option', '', name || 'بدون دسته');
      option.value = name;
      input.append(option);
    }
  }
  input.value = value ?? '';
  if (options.ltr) input.dir = 'ltr';
  input.required = options.required ?? true;
  input.oninput = () => onInput(input.value);
  wrapper.append(input);
  return wrapper;
}
function control(label, fn) {
  const button = el('button', 'outline small', label);
  button.type = 'button';
  button.onclick = fn;
  return button;
}
function rowFor(array, index, fields) {
  const row = el('div', 'field-row');
  row.append(...fields, control('حذف', () => {
    if (array === draft.categories) {
      for (const item of draft.gallery) if (item.category === array[index]) item.category = '';
    }
    array.splice(index, 1);
    editorFields();
  }));
  return row;
}
function prop(label, obj, fieldName, options) {
  return field(label, obj[fieldName], value => { obj[fieldName] = value; }, options);
}
const media = {ltr:true};
const optionalMedia = {ltr:true, required:false};
const definitions = {
  ideas: {blank: () => ({title:'', image:'', credit:''}), fields: item => [prop('نام طرح',item,'title'), prop('آدرس تصویر',item,'image',media), prop('نام طراح یا منبع (اختیاری)',item,'credit',{required:false})]},
  gallery: {blank: () => ({title:'', category:'', image:''}), fields: item => [prop('عنوان',item,'title'), prop('دسته',item,'category',{choices:draft.categories, required:false}), prop('آدرس تصویر (برای مقایسه، عکس بعد)',item,'image',media), prop('آدرس عکس قبل (برای مقایسه)',item,'before',optionalMedia)]},
  services: {blank: () => ({title:'', description:''}), fields: item => [prop('نام خدمت',item,'title'), prop('توضیح',item,'description')]},
  videos: {blank: () => ({title:'', url:'', poster:''}), fields: item => [prop('عنوان',item,'title'), prop('آدرس مستقیم فایل ویدیو',item,'url',media), prop('آدرس تصویر کاور (اختیاری)',item,'poster',optionalMedia)]}
};
function editorFields() {
  $('editor-tabs').replaceChildren(...Object.entries(tabs).map(([name,label]) => choice(label, name === tab, () => {
    tab = name;
    editorFields();
    $('editor-tabs').querySelector('[aria-pressed="true"]')?.focus();
  })));
  const container = $('fields');
  container.replaceChildren();
  const array = draft[tab];
  if (tab in definitions) {
    const def = definitions[tab];
    if (tab === 'videos') container.append(el('p','muted','آدرس مستقیم فایل MP4 یا WebM رو وارد کن.'));
    array.forEach((item,i) => container.append(rowFor(array,i,def.fields(item))));
    container.append(control('افزودن', () => { array.push(def.blank()); editorFields(); }));
  } else if (tab === 'categories') {
    array.forEach((item,i) => container.append(rowFor(array,i,[field('نام دسته',item,value => {
      const old = array[i];
      array[i] = value;
      for (const photo of draft.gallery) if (photo.category === old) photo.category = value;
    })])));
    container.append(control('افزودن دسته', () => { array.push(''); editorFields(); }));
  } else if (tab === 'seasons') {
    array.forEach((item,i) => {
      const card = rowFor(array,i,[prop('نام فصل',item,'name')]);
      const list = el('div');
      list.style.gridColumn = '1 / -1';
      item.colors.forEach((color,j) => list.append(rowFor(item.colors,j,[prop('نام رنگ',color,'name'),prop('کد رنگ (HEX)',color,'hex',media)])));
      list.append(control('افزودن رنگ', () => { item.colors.push({name:'', hex:'#d9a3a1'}); editorFields(); }));
      card.append(list);
      container.append(card);
    });
    container.append(control('افزودن فصل', () => { array.push({name:'',colors:[]}); editorFields(); }));
  } else {
    const row = el('div','field-row');
    row.append(prop('متن دکمه',draft.contact,'label',{required:false}),prop('لینک رزرو، تماس یا ایمیل',draft.contact,'url',optionalMedia));
    row.append(prop('آدرس استودیو',draft.contact,'address',{required:false}), prop('شماره تماس',draft.contact,'phone',optionalMedia));
    container.append(row);
  }
}

function validate() {
  const missing = value => !value.trim();
  if (draft.categories.some(missing) || new Set(draft.categories).size !== draft.categories.length) return 'نام دسته‌ها باید خالی نباشه و تکرار نشه.';
  if (draft.gallery.some(item => missing(item.title) || !safeUrl(item.image))) return 'عنوان و آدرس تصویر هر نمونه‌کار رو وارد کن.';
  if (draft.gallery.some(item => (item.category === comparison || item.before) && !safeUrl(item.before))) return 'برای نمونه‌کار قبل و بعد، آدرس عکس قبل رو هم وارد کن.';
  if (draft.ideas.some(item => missing(item.title) || !safeUrl(item.image))) return 'عنوان و آدرس تصویر هر ایده رو وارد کن.';
  if (draft.services.some(item => missing(item.title) || missing(item.description))) return 'نام و توضیح هر خدمت رو وارد کن.';
  if (draft.seasons.some(item => missing(item.name) || item.colors.some(color => missing(color.name) || !/^#[\da-f]{6}$/i.test(color.hex)))) return 'اسم فصل و رنگ و کد شش‌رقمی هر رنگ رو وارد کن.';
  if (draft.videos.some(item => missing(item.title) || !safeUrl(item.url) || (item.poster && !safeUrl(item.poster)))) return 'عنوان و آدرس معتبر هر ویدیو رو وارد کن.';
  if (draft.contact.url && !safeUrl(draft.contact.url, true)) return 'لینک تماس باید با https:// یا tel: یا mailto: شروع بشه.';
  return '';
}

$('edit').onclick = () => {
  draft = structuredClone(data);
  $('feedback').textContent = '';
  editorFields();
  $('editor').showModal();
};
$('edit-form').onsubmit = event => {
  event.preventDefault();
  const error = validate();
  if (error) { $('feedback').textContent = error; return; }
  try {
    localStorage.setItem(key, JSON.stringify(draft));
    localStorage.setItem(categoryUpdate, '1');
    data = structuredClone(draft);
    render();
    $('feedback').textContent = 'تغییرات در همین مرورگر ذخیره شد.';
  } catch {
    $('feedback').textContent = 'ذخیره در مرورگر ممکن نبود. می‌تونی فایل محتوا رو دانلود کنی.';
  }
};
$('export').onclick = () => {
  const error = validate();
  if (error) { $('feedback').textContent = error; return; }
  const url = URL.createObjectURL(new Blob([JSON.stringify(draft,null,2) + '\n'], {type:'application/json'}));
  const link = el('a');
  link.href = url;
  link.download = 'shim-lac-content.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  $('feedback').textContent = 'فایل محتوا آماده شد.';
};
render();
