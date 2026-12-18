const $ = id => document.getElementById(id);
const form = $('reservation-form');
// Validate at confirmation, when all required personal fields are visible.
form.noValidate = true;
const service = $('reserve-service');
const day = $('reserve-day');
const time = $('reserve-time');
const submit = $('reserve-submit');
const status = $('reserve-status');
const labels = {hand:'خدمات دست',foot:'خدمات پا',pedicure:'پدیکور'};
const calendar = new Intl.DateTimeFormat('fa-IR-u-ca-persian',{timeZone:'UTC',weekday:'long',month:'long',day:'numeric'});
const digits = new Intl.NumberFormat('fa-IR',{minimumIntegerDigits:2,useGrouping:false});
const dateLabel = date => calendar.format(new Date(date + 'T00:00:00Z'));
const timeLabel = minutes => digits.format(Math.floor(minutes/60)) + ':' + digits.format(minutes%60);
let revision = 0;
let submitting = false;
let pending;
const assistant = $('booking-assistant');
const conversation = $('assistant-conversation');
const toggle = $('assistant-toggle');
const next = $('assistant-next');
const back = $('assistant-back');
const retry = $('reserve-retry');
const prompt = $('assistant-prompt');
const summary = $('assistant-summary');
const fields = [service, day, time, $('reserve-name')];
const steps = [
  'سلام! برای چه خدمتی می‌خوای وقت بگیری؟',
  'چه روزی برات مناسبه؟',
  'کدوم ساعت آزاد رو انتخاب می‌کنی؟ ساعت‌ها به وقت مشهد هستن.',
  'اسم و شماره موبایلت رو وارد کن و جزئیات وقتت رو بررسی کن.',
  'وقتت ثبت شد. می‌بینیمت!'
];
let step = null;
let availabilityFailed = false;

function syncAssistantControls() {
  toggle.disabled = submitting;
  back.disabled = submitting;
  next.disabled = submitting || (step === 1 && !day.value) ||
    (step === 2 && (time.disabled || !time.value));
  retry.hidden = !availabilityFailed || (step !== null && step !== 1 && step !== 2);
  retry.disabled = submitting;
}

function showStep(value, moveFocus = false) {
  step = value;
  const active = step !== null;
  conversation.hidden = !active;
  toggle.setAttribute('aria-expanded', String(active));
  toggle.textContent = active ? 'فرم رزرو' : 'رزرو با دستیار';
  form.classList.toggle('reservation-guided', active);
  for (const label of form.querySelectorAll('[data-assistant-step]')) {
    label.hidden = active && Number(label.dataset.assistantStep) !== step;
  }
  back.hidden = !active || step === 0 || step === 4;
  next.hidden = !active || step === 3;
  next.textContent = step === 4 ? 'رزرو وقت دیگه' : 'ادامه';
  submit.hidden = active && step !== 3;
  $('assistant-progress').textContent = active && step < 4
    ? ['انتخاب خدمت', 'انتخاب روز', 'انتخاب ساعت', 'تأیید نوبت'][step]
    : '';
  prompt.textContent = active ? steps[step] : '';
  summary.hidden = step !== 3;
  summary.textContent = step === 3
    ? [labels[service.value], dateLabel(day.value), timeLabel(Number(time.value))].join(' · ')
    : '';
  syncAssistantControls();
  if (moveFocus) {
    const field = fields[step];
    const target = step === 4 ? next : field;
    (target && !target.disabled ? target : prompt).focus();
  }
}

prompt.tabIndex = -1;
toggle.onclick = () => {
  status.textContent = '';
  if (step === null) showStep(0, true);
  else showStep(null);
};
next.onclick = () => {
  if (step === 4) {
    status.textContent = '';
    showStep(0, true);
  } else if (step !== null && step < 3 && !next.disabled) {
    status.textContent = '';
    showStep(step + 1, true);
  }
};
back.onclick = () => {
  if (step === null || step < 1 || step > 3) return;
  status.textContent = '';
  showStep(step - 1, true);
};
showStep(null);
assistant.hidden = false;

async function availability() {
  const current = ++revision;
  availabilityFailed = false;
  submit.disabled = true;
  time.disabled = true;
  time.replaceChildren(new Option('در حال بررسی…',''));
  syncAssistantControls();
  try {
    const params = new URLSearchParams({service:service.value});
    if (day.value) params.set('day',day.value);
    const response = await fetch('/api/availability?' + params);
    if (!response.ok) throw new Error();
    const result = await response.json();
    if (current !== revision) return;
    if (!day.options.length) {
      const first = new Date(result.today + 'T00:00:00Z');
      for (let offset=0; offset<=30; offset++) {
        const date = new Date(+first + offset*86400000);
        if (date.getUTCDay() === 5) continue;
        const value = date.toISOString().slice(0,10);
        day.add(new Option(dateLabel(value),value));
      }
      if (day.value !== result.today) return availability();
    }
    $('manage-bookings').hidden = !result.owner;
    time.replaceChildren(new Option(result.slots.length ? 'انتخاب ساعت' : 'ساعت آزادی باقی نمانده',''));
    for (const start of result.slots) time.add(new Option(timeLabel(start),String(start)));
    time.disabled = !result.slots.length;
  } catch {
    if (current === revision) {
      availabilityFailed = true;
      time.replaceChildren(new Option('دریافت ساعت‌ها ممکن نشد',''));
    }
  } finally {
    if (current === revision) syncAssistantControls();
  }
}
function refresh() { status.textContent = ''; availability(); }
retry.onclick = availability;
service.onchange = refresh;
day.onchange = refresh;
time.onchange = () => {
  submit.disabled = submitting || !time.value;
  syncAssistantControls();
};
form.onsubmit = async event => {
  event.preventDefault();
  if (step !== null && step < 3) { if (!submitting) next.click(); return; }
  if (submitting || !time.value || (step !== null && step !== 3)) return;
  if (!form.reportValidity()) return;
  const payload = {service:service.value,day:day.value,start:Number(time.value),name:$('reserve-name').value,phone:$('reserve-phone').value};
  const signature = JSON.stringify(payload);
  if (pending?.signature !== signature) pending = {signature,id:crypto.randomUUID()};
  submitting = true;
  for (const id of ['reserve-service','reserve-day','reserve-time','reserve-name','reserve-phone','reserve-submit']) $(id).disabled = true;
  syncAssistantControls();
  status.textContent = 'در حال ثبت وقت…';
  try {
    const response = await fetch('/api/book',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,id:pending.id})});
    if (response.ok) {
      const result = await response.json();
      status.textContent = 'وقتت ثبت شد. ' + labels[result.service] + '، ' + dateLabel(result.day) + ' ساعت ' + timeLabel(result.start);
      pending = null;
      $('reserve-name').value = '';
      $('reserve-phone').value = '';
      await availability();
      if (step !== null) showStep(4);
    } else if (response.status === 409) {
      status.textContent = 'این ساعت تازه پر شد. لطفاً ساعت دیگری انتخاب کن.';
      await availability();
      if (step !== null) showStep(2, true);
    } else if (response.status === 429) {
      const minutes = Math.max(1, Math.ceil(Number(response.headers.get('Retry-After')) / 60));
      status.textContent = 'تعداد درخواست‌ها زیاد شده. ' + digits.format(minutes).replace(/^۰/, '') + ' دقیقه دیگه دوباره امتحان کن.';
    } else if (response.status === 422) {
      status.textContent = 'با این شماره سه وقت فعال داری. برای هماهنگی بیشتر به شیما پیام بده.';
    } else {
      status.textContent = response.status === 400 ? 'نام، شماره موبایل ایران و ساعت انتخابی رو بررسی کن.' : 'ثبت وقت تأیید نشد. دوباره تلاش کن.';
    }
  } catch {
    status.textContent = 'ارتباط قطع شد. برای بررسی نتیجه دوباره دکمهٔ ثبت رو بزن.';
  } finally {
    submitting = false;
    for (const id of ['reserve-service','reserve-day','reserve-name','reserve-phone']) $(id).disabled = false;
    if (time.value) { time.disabled = false; submit.disabled = false; }
    syncAssistantControls();
    if (step === 4) next.focus();
  }
};

async function showAppointments() {
  const list = $('appointments-list');
  const message = $('appointments-status');
  message.textContent = 'در حال دریافت نوبت‌ها…';
  list.replaceChildren();
  try {
    const response = await fetch('/api/appointments');
    if (!response.ok) throw new Error();
    const {appointments} = await response.json();
    message.textContent = appointments.length ? '' : 'نوبتی ثبت نشده.';
    for (const item of appointments) {
      const row = document.createElement('article');
      row.className = 'appointment';
      const title = document.createElement('h3');
      title.textContent = dateLabel(item.day) + '، ' + timeLabel(item.start) + ' تا ' + timeLabel(item.end) + ' · ' + labels[item.service];
      const person = document.createElement('p');
      person.append(item.name + ' · ');
      const phone = document.createElement('a');
      phone.href = 'tel:' + item.phone;
      phone.dir = 'ltr';
      phone.textContent = item.phone;
      person.append(phone);
      const cancel = document.createElement('button');
      cancel.className = 'outline';
      cancel.textContent = 'لغو نوبت';
      cancel.onclick = async () => {
        if (cancel.textContent === 'لغو نوبت') { cancel.textContent = 'تأیید لغو و آزاد کردن ساعت'; return; }
        cancel.disabled = true;
        try {
          const result = await fetch('/api/cancel',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:item.id})});
          if (!result.ok) throw new Error();
          await Promise.all([showAppointments(), availability()]);
        } catch { message.textContent = 'لغو نوبت انجام نشد.'; cancel.disabled = false; }
      };
      row.append(title,person,cancel);
      list.append(row);
    }
  } catch { message.textContent = 'دریافت نوبت‌ها ممکن نشد.'; }
}
$('manage-bookings').onclick = () => { $('appointments').showModal(); showAppointments(); };
availability();
