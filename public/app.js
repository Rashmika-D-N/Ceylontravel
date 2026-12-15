import { parseTrip } from './trip-parser.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const icons = {
  brand: '<path d="M13 2 4 13h7l-1 9 10-12h-7z" fill="currentColor"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5z"/>',
  pin: '<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  plane: '<path d="M17 21v-7l-10-4-4 2-1-3 6-4 4 2 6-4c1.6-1 3.5.4 2.4 2.2l-4 6 3.6 7.2z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2m18 0v-2a4 4 0 0 0-3-3.9"/><circle cx="9.5" cy="7.5" r="3.5"/><path d="M16 4.1a3.5 3.5 0 0 1 0 6.8"/>',
  user: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 21v-2a5 5 0 0 1 5-5h5a5 5 0 0 1 5 5v2"/>',
  car: '<path d="M5 17H3v-5l2-2 2-5h10l2 5 2 2v5h-2m-14 0h14M5 17v2m14-2v2M5 10h14m-13 4h2m8 0h2"/>',
  wheel: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/><path d="M3.5 9.5h17m-8.5 4.5v7m-2-8-4 5m8-5 4 5"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  heart: '<path d="M20.4 5.6a5 5 0 0 0-7.1 0L12 7l-1.3-1.4a5 5 0 0 0-7.1 7.1L12 21l8.4-8.3a5 5 0 0 0 0-7.1Z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  back: '<path d="M20 12H5m6-6-6 6 6 6"/>',
  map: '<path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2zm6-2v16m6-14v16"/>',
  gearbox: '<path d="M5 5v14m7-14v14m7-14v7H5"/><circle cx="5" cy="5" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="19" cy="5" r="1"/>',
  snow: '<path d="M12 2v20M3.4 7l17.2 10m0-10L3.4 17M8 4l4 3 4-3m-8 16 4-3 4 3M3 11l4 1 1 5m13-6-4 1-1 5"/>',
  star: '<path d="m12 2 3 6 7 .9-5 5 1.3 7L12 17.5 5.7 21 7 14l-5-5 7-.9z"/>',
  pause: '<path d="M9 5v14m6-14v14" stroke-width="3"/>',
  play: '<path d="m8 4 12 8-12 8z" fill="currentColor" stroke="none"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>'
};
const icon = name => '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (icons[name] || '') + '</svg>';
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);
const e = escapeHTML;
const whole = new Intl.NumberFormat('en-LK');
const money = amount => 'LKR ' + whole.format(amount);
const dates = (start, end) => start === end ? niceDate(start) : niceDate(start) + ' – ' + niceDate(end);
const niceDate = date => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(date));
const roleLabel = { traveller: 'Traveller', driver: 'Driver', owner: 'Vehicle owner', admin: 'Administrator' };
const statusLabel = { requested: 'Awaits approval', confirmed: 'Confirmed', declined: 'Declined', cancelled: 'Cancelled', expired: 'Expired', completed: 'Completed', pending: 'Under review', approved: 'Approved', rejected: 'Changes needed' };
const statusTone = { requested: 'warn', pending: 'warn', declined: 'bad', rejected: 'bad', cancelled: 'dim', expired: 'dim' };
const storage = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem('ceylon:' + key)) ?? fallback; }
  catch { return fallback; }
};
const saveLocal = (key, value) => {
  try { localStorage.setItem('ceylon:' + key, JSON.stringify(value)); }
  catch { /* The browser can disable storage. */ }
};
const blankPlan = () => ({ days: [{ from: '', to: '', note: '' }], passengers: 2, category: '' });
const state = {
  user: null, demo: false, locations: [], categories: [], modes: {}, today: '',
  mode: '', category: '', search: {}, expanded: false, savedOnly: false, sort: '', ac: false, rentals: false,
  favorites: new Set(storage('favorites', [])), plan: storage('plan', null) || blankPlan(),
  intent: null, bookingDraft: null, fleetTicket: 0, routeTicket: 0
};
const view = $('#view');
const landing = $('#landing');
const searchForm = $('#search-form');
const hero = $('.hero');
const header = $('#header');
const rideDialog = $('#ride-dialog');
const rideBody = $('#ride-dialog-body');
const landingRoutes = new Set(['', 'vehicles', 'partners']);
const controls = [
  { id: '', label: 'All vehicles', icon: 'car' },
  { id: 'chauffeur', label: 'With a driver', icon: 'user' },
  { id: 'self', label: 'Self-drive', icon: 'wheel' },
  { id: 'driver', label: 'Driver only', icon: 'compass' }
];

function fillIcons(root) {
  $$('[data-icon]', root).forEach(element => { element.innerHTML = icon(element.dataset.icon); });
}
function option(value, label, selected) {
  return '<option value="' + e(value) + '"' + (String(value) === String(selected) ? ' selected' : '') + '>' + e(label) + '</option>';
}
const locationOptions = (selection, all = 'All pickup locations') => option('', all, selection) +
  state.locations.map(name => option(name, name, selection)).join('');
const seatOptions = (selection, max = 16) => Array.from({ length: max }, (_, i) => option(i + 1, (i + 1) + (i ? ' passengers' : ' passenger'), selection)).join('');
const categoryOptions = (selection, includeAll = false) => (includeAll ? option('', 'Any vehicle', selection) : '') +
  state.categories.map(name => option(name, name, selection)).join('');
const statusPill = status => '<span class="pill ' + (statusTone[status] || '') + '">' + e(statusLabel[status] || status) + '</span>';
const backLink = (target, label) => '<a class="back-link" href="#' + target + '">' + icon('back') + ' ' + e(label) + '</a>';
const empty = (title, copy = '', action = '') => '<div class="empty"><h3>' + e(title) + '</h3>' + (copy ? '<p>' + e(copy) + '</p>' : '') + action + '</div>';
const formError = '<p class="form-error" role="alert" hidden></p>';
const field = (name, label, input) => '<label class="field"><span>' + e(label) + '</span>' + input.replace('data-name', 'name="' + name + '"') + '</label>';
const value = (name, text, extra = '') => field(name, text, '<input data-name value="' + e(extra) + '">');

async function api(path, { method = 'GET', data } = {}) {
  const options = { method, headers: { Accept: 'application/json' } };
  if (data !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(data);
  }
  const response = await fetch('/api/' + path, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'The request could not be completed.');
  return result;
}

let toastTimer;
function toast(message) {
  const notice = $('#notice');
  notice.textContent = message;
  notice.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { notice.hidden = true; }, 4200);
}
function setError(parent, message) {
  const error = $('.form-error', parent);
  if (!error) return;
  error.textContent = message || '';
  error.hidden = !message;
}
function handleForm(form, handler) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = $('button[type="submit"]', form);
    if (button) button.disabled = true;
    setError(form);
    try { await handler(Object.fromEntries(new FormData(form)), form); }
    catch (error) { setError(form, error.message); }
    finally { if (button) button.disabled = false; }
  });
}
function routeTo(hash, entry = null) {
  const destination = '#' + hash;
  if (location.hash !== destination && !(hash === '' && !location.hash)) {
    history.pushState(entry, '', destination);
  }
  renderRoute();
}
function renderAccount() {
  const account = $('#account-link');
  account.href = state.user ? '#workspace' : '#signin';
  account.innerHTML = (state.user ? 'Dashboard' : 'Sign in') + ' ' + icon('user');
}

const scenes = $$('.scene', hero);
const sceneNotes = $$('.scene-note', hero);
const sceneButtons = $$('.slide-thumb', hero);
const heroTitle = $('#hero-title');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let sceneNumber = 0;
let slideTimer;
let sceneChange = null;
let queuedScene = null;
let heroHeight = 1;
let scrollFrame = null;
let heroOnscreen = true;
let paintedAt = -1;
let paintedHeight = 0;
let paused = reducedMotion.matches;

function paintParallax() {
  scrollFrame = null;
  if (landing.hidden) return;
  const scroll = Math.max(0, window.scrollY);
  header.classList.toggle('is-scrolled', scroll > Math.min(110, heroHeight * .2));
  const onscreen = scroll < heroHeight * .86;
  if (heroOnscreen !== onscreen) {
    heroOnscreen = onscreen;
    scheduleScene();
  }
  const travel = reducedMotion.matches ? 0 : Math.min(scroll, heroHeight);
  if (paintedAt === travel && paintedHeight === heroHeight) return;
  paintedAt = travel;
  paintedHeight = heroHeight;
  hero.style.setProperty('--scene-shift', (travel * .34).toFixed(1) + 'px');
  hero.style.setProperty('--title-shift', (travel * .16).toFixed(1) + 'px');
  hero.style.setProperty('--rail-shift', (travel * .21).toFixed(1) + 'px');
  hero.style.setProperty('--cloud-front-shift', (-travel * .28).toFixed(1) + 'px');
  hero.style.setProperty('--cloud-back-shift', (-travel * .13).toFixed(1) + 'px');
  hero.style.setProperty('--hero-alpha', Math.max(0, 1 - travel / (heroHeight * .81)).toFixed(3));
}
function queueParallax() {
  if (scrollFrame === null) scrollFrame = requestAnimationFrame(paintParallax);
}
function measureHero() {
  heroHeight = hero.offsetHeight || heroHeight;
  queueParallax();
}

function scheduleScene() {
  clearTimeout(slideTimer);
  hero.classList.toggle('motion-idle', paused || !heroOnscreen || document.hidden || rideDialog.open);
  if (!paused && heroOnscreen && !document.hidden && !landing.hidden && !rideDialog.open && !assistant.open && !reducedMotion.matches) {
    slideTimer = setTimeout(() => showScene((sceneNumber + 1) % scenes.length), 9000);
  }
}
function updateRotationControl() {
  const button = $('#rotation-toggle');
  button.hidden = reducedMotion.matches;
  button.innerHTML = icon(paused ? 'play' : 'pause');
  button.setAttribute('aria-label', paused ? 'Play slideshow' : 'Pause slideshow');
}
function commitScene(previous, next) {
  scenes[previous].classList.remove('current');
  sceneNotes[previous].classList.remove('current');
  scenes[next].classList.add('current');
  sceneNotes[next].classList.add('current');
  scenes[next].classList.remove('incoming');
  sceneNotes[next].classList.remove('incoming');
}
function finishSceneChange() {
  if (!sceneChange) return;
  commitScene(sceneChange.previous, sceneNumber);
  hero.classList.remove('is-changing');
  sceneChange = null;
  const next = queuedScene;
  queuedScene = null;
  if (next === null) scheduleScene();
  else requestAnimationFrame(() => requestAnimationFrame(() => showScene(next)));
}
function showScene(number) {
  if (sceneChange) {
    queuedScene = number === sceneNumber ? null : number;
    return;
  }
  if (number === sceneNumber) return scheduleScene();
  clearTimeout(slideTimer);
  const previous = sceneNumber;
  sceneNumber = number;
  heroTitle.textContent = $('.hero-headline', scenes[number]).textContent;
  sceneNotes[previous].setAttribute('aria-hidden', 'true');
  sceneNotes[number].removeAttribute('aria-hidden');
  hero.style.setProperty('--active-slot', String(number + .5));
  sceneButtons.forEach((button, index) => {
    button.classList.toggle('selected', index === number);
    button.setAttribute('aria-pressed', String(index === number));
  });
  if (reducedMotion.matches) {
    commitScene(previous, number);
    scheduleScene();
  } else {
    sceneChange = { previous };
    scenes[number].classList.add('incoming');
    sceneNotes[number].classList.add('incoming');
    hero.classList.add('is-changing');
  }
}

function favoriteButton(item) {
  const selected = state.favorites.has(item.id);
  return '<button class="icon-button heart-button" data-favorite="' + e(item.id) + '" aria-label="' + (selected ? 'Remove saved ride' : 'Save ride') + '" aria-pressed="' + selected + '">' + icon('heart') + '</button>';
}
function rideCard(item, index) {
  const label = item.audience === 'drivers' ? 'Driver rental' :
    item.mode === 'both' ? 'Driver optional' : state.modes[item.mode];
  const specs = item.mode === 'driver'
    ? '<span>' + icon('user') + ' Private driver</span>'
    : '<span>' + icon('users') + ' ' + item.seats + ' seats</span><span>' + icon('gearbox') + ' ' + e(item.transmission) + '</span>';
  return `<article class="ride-card">
    <a class="ride-link" href="#ride/${e(item.id)}">
      <div class="ride-photo"><img src="${e(item.image)}" alt="" loading="${index < 4 ? 'eager' : 'lazy'}" decoding="async"><span class="ride-tag">${e(label)}</span></div>
      <div class="ride-content">
        <div class="ride-meta">${icon('pin')} ${e(item.location)}</div><h3>${e(item.title)}</h3>
        <div class="ride-specs">${specs}</div>
        <div class="ride-bottom"><span><strong>${money(item.rate)}</strong> <small>/ day</small></span>${icon('arrow')}</div>
      </div>
    </a>${favoriteButton(item)}</article>`;
}

function renderSearchControls() {
  $('#search-modes').innerHTML = controls.map(item =>
    '<button type="button" class="mode-button" data-mode="' + item.id + '" aria-pressed="' + (state.mode === item.id) + '">' + icon(item.icon) + ' ' + item.label + '</button>'
  ).join('');
  $('#search-label').textContent = state.mode === 'driver' ? 'Find a driver' : 'Find a ride';
}
function renderFleetControls() {
  const group = $('#categories');
  $('#fleet-controls').hidden = !(state.expanded || state.savedOnly || state.mode || state.category);
  group.hidden = state.mode === 'driver';
  group.innerHTML = ['', ...state.categories].map(item =>
    '<button class="filter-button" type="button" data-category="' + e(item) + '" aria-pressed="' + (state.category === item) + '">' + e(item || 'All types') + '</button>'
  ).join('');
  $('#extra-filters').hidden = !state.expanded;
  $('#ac-filter').closest('label').hidden = state.mode === 'driver';
  $('#show-all').innerHTML = state.savedOnly ? 'Back to fleet ' + icon('arrow') : state.expanded ? 'Show featured ' + icon('arrow') : 'Browse all vehicles ' + icon('arrow');
}
async function renderFleet() {
  const ticket = ++state.fleetTicket;
  renderSearchControls();
  renderFleetControls();
  const grid = $('#fleet-grid');
  grid.setAttribute('aria-busy', 'true');
  const count = $('#result-count');
  const query = new URLSearchParams();
  for (const [key, val] of Object.entries({ ...state.search, category: state.category, mode: state.mode, sort: state.sort })) {
    if (val && !state.savedOnly) query.set(key, val);
  }
  if (state.ac && state.mode !== 'driver' && !state.savedOnly) query.set('ac', '');
  if (state.rentals && !state.savedOnly) query.set('rentals', '');
  try {
    let list = await api('listings?' + query);
    if (state.savedOnly) {
      const drivers = await api('listings?mode=driver');
      list = [...list, ...drivers].filter(item => state.favorites.has(item.id));
    }
    if (ticket !== state.fleetTicket) return;
    const visible = state.expanded || state.category || state.savedOnly ? list : list.slice(0, 4);
    const kind = state.savedOnly ? 'saved rides' : state.mode === 'driver' ? 'drivers' : 'vehicles';
    count.textContent = (visible.length < list.length ? visible.length + ' of ' : '') + list.length + ' ' + kind;
    const description = $('#fleet-description');
    description.textContent = state.savedOnly ? 'Your saved vehicles and drivers.' :
      state.rentals ? 'Vehicles that owners make available to drivers with an approved profile.' :
      state.mode === 'driver' ? 'Hire a local driver if you already have a vehicle.' : '';
    description.hidden = !description.textContent;
    grid.innerHTML = visible.length ? visible.map(rideCard).join('') : empty(
      state.savedOnly ? 'Your saved list is empty' : 'No matching ' + kind,
      state.savedOnly ? 'Tap the heart on any listing to keep it here.' : 'Try a different pickup point, vehicle type or date range.',
      '<button class="button outline" data-action="' + (state.savedOnly ? 'all' : 'reset') + '">' + (state.savedOnly ? 'Browse the fleet' : 'Reset filters') + '</button>'
    );
    const reset = $('[data-action="reset"]', grid);
    if (reset && !state.search.location && !state.search.start && !state.category && !state.mode && !state.ac && !state.search.passengers) reset.hidden = true;
    if (!reducedMotion.matches) {
      grid.getAnimations().forEach(animation => animation.cancel());
      grid.animate(
        [{ opacity: .42, transform: 'translateY(10px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 340, easing: 'cubic-bezier(.22,.61,.36,1)' }
      );
    }
  } catch (error) {
    if (ticket === state.fleetTicket) grid.innerHTML = empty('Rides could not be loaded', error.message, '<button class="button outline" data-action="retry">Try again</button>');
  } finally {
    if (ticket === state.fleetTicket) grid.removeAttribute('aria-busy');
  }
}

function resetFleet() {
  Object.assign(state, { mode: '', category: '', sort: '', ac: false, search: {}, savedOnly: false, expanded: false, rentals: false });
  searchForm.reset();
  $('#sort').value = '';
  $('#ac-filter').checked = false;
  searchForm.elements.end.min = state.today;
  setError(searchForm);
}
function searchFleet() {
  if (location.hash === '#vehicles') {
    if (landing.hidden) renderRoute();
    else {
      renderFleet();
      $('#vehicles').scrollIntoView();
    }
  } else routeTo('vehicles');
}
function setSearch(overrides) {
  for (const key of ['location', 'start', 'end', 'passengers']) {
    if (key in overrides) searchForm.elements[key].value = overrides[key];
  }
  state.search = Object.fromEntries(new FormData(searchForm));
  state.savedOnly = false;
  state.expanded = true;
  searchFleet();
}

function updateDateMinimum(form) {
  const start = form.elements.start;
  const end = form.elements.end;
  end.min = start.value || state.today;
  if (start.value && end.value && end.value < start.value) end.value = '';
}
function tripDays(start, end) {
  return start && end && end >= start ? Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1 : 0;
}
function planText(plan) {
  return plan.days.map((day, i) => day.from || day.to || day.note
    ? 'Day ' + (i + 1) + ' · ' + [day.from, day.to].filter(Boolean).join(' → ') + (day.note ? ' · ' + day.note : '') : '')
    .filter(Boolean).join('\n').slice(0, 3600);
}
function hasPlan() { return Boolean(planText(state.plan)); }

async function renderRide(id, ticket) {
  const item = await api('listings/' + encodeURIComponent(id));
  if (ticket !== state.routeTicket) return;
  const isDriver = item.mode === 'driver';
  const maxSeats = isDriver ? 16 : item.seats;
  const saved = state.bookingDraft?.listing === item.id ? state.bookingDraft : {};
  const start = saved.start || state.search.start || '';
  const end = saved.end || state.search.end || '';
  const passengers = Math.min(Number(saved.passengers || state.search.passengers || 1), maxSeats);
  const modes = item.mode === 'both' ? ['chauffeur', 'self'] : [item.mode];
  const mode = modes.includes(saved.mode || state.mode) ? saved.mode || state.mode : modes[0];
  $('.ride-dialog-bar span', rideDialog).textContent = isDriver ? 'Driver details' : 'Vehicle details';
  rideBody.innerHTML = `
  <div class="detail-grid">
    <div>
      <div class="detail-photo"><img src="${e(item.image)}" alt="${e(item.title)}"></div>
      <div class="detail-copy">
        <p class="location-line">${icon('pin')} ${e(item.location)} ${item.sample ? '<span class="pill dim">Sample listing</span>' : item.image.startsWith('/assets/') ? '<span class="pill dim">Illustrative photo</span>' : ''}</p>
        <h2 id="ride-title">${e(item.title)}</h2>
        <div class="detail-specs">
          <span class="pill">${e(state.modes[item.mode])}</span>
          ${isDriver ? '' : '<span class="pill">' + icon('users') + ' ' + item.seats + ' seats</span><span class="pill">' + icon('gearbox') + ' ' + e(item.transmission) + '</span>'}
          ${item.ac && !isDriver ? '<span class="pill">' + icon('snow') + ' Air conditioning</span>' : ''}
          ${item.rating ? '<span class="pill">' + icon('star') + ' ' + item.rating + ' rating</span>' : ''}
        </div>
        <p>${e(item.description)}</p>
        ${item.reviews.length ? '<div class="detail-specs tile-list">' + item.reviews.map(review => '<div class="tile"><strong>' + e(review.name) + ' · ' + review.rating + '/5</strong><p>' + e(review.body) + '</p></div>').join('') + '</div>' : ''}
      </div>
    </div>
    <div class="paper detail-book"><h2>${item.sample ? 'Try a booking' : 'Request a booking'}</h2>
      <p><strong>${money(item.rate)}</strong> <span class="price-caption">per day</span></p>
      <form id="booking-form" class="form-stack">
        <div class="form-grid">
          ${field('start', 'Start date', '<input data-name type="date" required min="' + state.today + '" value="' + e(start) + '">')}
          ${field('end', 'End date', '<input data-name type="date" required min="' + (e(start) || state.today) + '" value="' + e(end) + '">')}
          ${field('passengers', 'Passengers', '<select data-name>' + seatOptions(passengers, maxSeats) + '</select>')}
          ${field('mode', 'Booking type', '<select data-name>' + modes.map(x => option(x, state.modes[x], mode)).join('') + '</select>')}
        </div>
        ${hasPlan() ? '<label class="checkbox"><input type="checkbox" name="attach" ' + (saved.attach === undefined || saved.attach ? 'checked' : '') + '> Include my planned itinerary</label><p class="form-note text-lines">' + e(planText(state.plan)) + '</p>' : ''}
        <div class="price-line"><span id="book-days">Estimated total</span><strong id="book-total">—</strong></div>
        ${item.deposit ? '<p class="form-note">Security deposit quoted by the owner: ' + money(item.deposit) + '</p>' : ''}
        <p class="form-note">${item.sample ? 'This is a demo reservation. No provider is contacted.' : 'The provider confirms your dates. No online payment is collected.'}</p>
        ${formError}<button class="button primary" type="submit">${state.user ? item.sample ? 'Make demo booking' : 'Send booking request' : 'Sign in to continue'}</button>
      </form>
    </div>
  </div>`;
  const form = $('#booking-form', rideBody);
  const update = () => {
    updateDateMinimum(form);
    const days = tripDays(form.elements.start.value, form.elements.end.value);
    $('#book-days').textContent = days ? days + (days === 1 ? ' rental day' : ' rental days') : 'Estimated total';
    $('#book-total').textContent = days ? money(days * item.rate) : '—';
  };
  form.addEventListener('input', update);
  update();
  handleForm(form, async data => {
    if (tripDays(data.start, data.end) > 90) throw new Error('Choose a trip of up to 90 days.');
    if (!state.user) {
      state.bookingDraft = { ...data, attach: Boolean(data.attach), listing: id };
      state.intent = { next: 'ride/' + id, role: 'traveller' };
      return routeTo('signin');
    }
    const result = await api('bookings', { method: 'POST', data: { ...data, listing: id, itinerary: data.attach ? planText(state.plan) : '' } });
    state.bookingDraft = null;
    toast(result.sample ? 'Demo booking saved.' : 'Booking request sent.');
    routeTo('booking/' + result.id);
  });
}

function renderAuth(signup) {
  const role = state.intent?.role || 'traveller';
  const name = signup ? 'Create an account' : 'Welcome back.';
  view.innerHTML = `<div class="auth-layout"><div class="auth-image"><p>Sri Lanka.<br><em>Your way.</em></p></div>
    <div class="auth-form"><p class="eyebrow section-kicker">CEYLONDRIVE ACCOUNT</p><h1>${name}</h1>
      <form class="form-stack" id="auth-form">
        ${signup ? field('name', 'Full name', '<input data-name required autocomplete="name" maxlength="80" minlength="2">') : ''}
        ${field('email', 'Email address', '<input data-name type="email" required maxlength="254" autocomplete="email">')}
        ${field('password', 'Password', '<input data-name type="password" required maxlength="128" autocomplete="' + (signup ? 'new-password" minlength="10' : 'current-password') + '">')}
        ${signup ? field('role', 'Account type', '<select data-name>' + ['traveller', 'driver', 'owner'].map(id => option(id, roleLabel[id], role)).join('') + '</select>') : ''}
        ${formError}<button class="button primary" type="submit">${signup ? 'Create account' : 'Sign in'}</button>
        <p class="form-note">${signup ? 'Already have an account?' : 'New to CeylonDrive?'} <a class="back-link" href="#${signup ? 'signin' : 'signup'}">${signup ? 'Sign in' : 'Create an account'}</a></p>
      </form>
    </div></div>`;
  handleForm($('#auth-form'), async data => {
    const result = await api(signup ? 'register' : 'login', { method: 'POST', data });
    state.user = result.user;
    renderAccount();
    const next = state.intent?.next;
    state.intent = null;
    routeTo(next || 'workspace');
  });
}

function bookingTile(item) {
  const incoming = item.provider_id === state.user.id;
  return `<article class="tile"><div class="tile-head"><div><h3>${e(item.title)}</h3>
  <p>${e(dates(item.start_date, item.end_date))} · ${e(incoming ? item.requester : state.modes[item.mode])}</p></div>${statusPill(item.status)}</div>
  <div class="row-actions"><a class="button outline" href="#booking/${e(item.id)}">View booking</a>
  <span class="form-note">${money(item.amount)}${item.sample ? ' · Sample' : ''}</span></div></article>`;
}

function listingTile(item) {
  return `<article class="tile"><div class="tile-head"><div><h3>${e(item.title)}</h3><p>${e(item.location)} · ${e(state.modes[item.mode])}</p></div>
  ${statusPill(item.state)}</div><p>${money(item.rate)} / day · ${item.active ? 'Enabled' : 'Paused'}</p>
  <div class="row-actions"><a class="button outline" href="#edit/${e(item.id)}">Edit</a><a class="button outline" href="#availability/${e(item.id)}">Availability</a>
  ${item.state === 'approved' ? '<button class="button outline" data-listing-toggle="' + e(item.id) + '" data-active="' + !item.active + '">' + (item.active ? 'Pause' : 'Enable') + '</button>' : ''}
  ${item.state === 'approved' && item.active && item.audience === 'all' ? '<a class="button text" href="#ride/' + e(item.id) + '">View listing</a>' : ''}</div></article>`;
}

async function renderWorkspace(ticket) {
  if (state.user.role === 'admin') return renderAdmin(ticket);
  const data = await api('workspace');
  if (ticket !== state.routeTicket) return;
  const partner = ['owner', 'driver'].includes(state.user.role);
  const driverProfile = data.listings.find(item => item.mode === 'driver');
  const own = data.bookings.filter(item => item.requester_id === state.user.id);
  const incoming = data.bookings.filter(item => item.provider_id === state.user.id);
  view.innerHTML = `
    <header class="view-header"><p class="eyebrow section-kicker">${e(roleLabel[state.user.role].toUpperCase())} DASHBOARD</p>
      <h1>Hello, <em>${e(state.user.name.split(' ')[0])}.</em></h1>
      <div class="form-actions"><a class="button primary" href="#itinerary">${icon('map')} Plan a trip</a>
      ${driverProfile?.state === 'approved' ? '<button class="button outline" data-action="driver-rentals">Find a vehicle to rent</button>' : ''}
      <button class="button outline" data-action="logout">Sign out</button></div>
    </header>
    <div class="workspace-grid">
      <div>
        ${partner ? '<section class="workspace-section"><h2>Incoming requests</h2><div class="tile-list">' + (incoming.length ? incoming.map(bookingTile).join('') : empty('No requests yet', 'Booking requests for your active listings will appear here.')) + '</div></section>' : ''}
        <section class="workspace-section"><h2>${partner ? 'My bookings' : 'My trips'}</h2><div class="tile-list">
          ${own.length ? own.map(bookingTile).join('') : empty('No bookings yet', 'Find a ride to start your next trip.', '<a class="button outline" href="#vehicles">Find a ride</a>')}
        </div></section>
      </div>
      ${partner ? '<section class="workspace-section"><h2>My listings</h2><div class="form-actions listings-actions">' +
        (state.user.role === 'driver' && !driverProfile ? '<a class="button outline" href="#new-driver">Add driver profile</a>' : '') +
        '<a class="button outline" href="#new-vehicle">' + icon('plus') + ' Add vehicle</a></div><div class="tile-list">' +
        (data.listings.length ? data.listings.map(listingTile).join('') : empty('No listings yet', 'Add your service or vehicle and submit it for review.')) + '</div></section>' : ''}
    </div>`;
}

async function renderAvailability(id, ticket) {
  const [workspace, blocks] = await Promise.all([api('workspace'), api('listings/' + id + '/availability')]);
  if (ticket !== state.routeTicket) return;
  const listing = workspace.listings.find(item => item.id === id);
  if (!listing) throw new Error('This listing is unavailable.');
  const bookings = workspace.bookings.filter(item => item.listing_id === id && ['requested', 'confirmed'].includes(item.status));
  view.innerHTML = backLink('workspace', 'Back to dashboard') + `
    <header class="view-header"><p class="eyebrow section-kicker">${e(listing.title.toUpperCase())}</p><h1>Manage <em>availability.</em></h1>
      <p>Block the dates when you or this vehicle are unavailable. Booking requests and confirmed dates also appear here.</p>
    </header><div class="workspace-grid"><div class="stack">
      <form class="paper form-stack" id="availability-form">
        <h2>Block dates</h2><div class="form-grid">
          ${field('start', 'Start date', '<input data-name type="date" required min="' + state.today + '">')}
          ${field('end', 'End date', '<input data-name type="date" required min="' + state.today + '">')}
        </div>${formError}<button class="button primary" type="submit">Block dates</button>
      </form>
      <section class="tile-list"><h2>Blocked dates</h2>${blocks.length ? blocks.map(block => '<div class="tile"><div class="tile-head"><strong>' +
      e(dates(block.start_date, block.end_date)) + '</strong><button class="button outline" data-date-block="' + e(block.id) + '" data-listing="' + e(id) +
      '">Make available</button></div></div>').join('') : empty('No dates blocked')}</section>
    </div><section class="tile-list"><h2>Reserved dates</h2>${bookings.length ? bookings.map(bookingTile).join('') : empty('No reserved dates')}</section></div>`;
  const form = $('#availability-form');
  form.elements.start.addEventListener('change', () => updateDateMinimum(form));
  handleForm(form, async data => {
    await api('listings/' + id + '/availability', { method: 'POST', data });
    toast('Dates blocked.');
    await renderRoute();
  });
}

async function renderAdmin(ticket) {
  const queue = await api('admin/queue');
  if (ticket !== state.routeTicket) return;
  view.innerHTML = `<header class="view-header"><p class="eyebrow section-kicker">ADMINISTRATOR</p><h1>Verification <em>queue.</em></h1>
  <button class="button outline" data-action="logout">Sign out</button></header>
  <div class="tile-list booking-panel">
    ${queue.length ? queue.map(item => `<article class="tile">
    <div class="tile-head"><div><h3>${e(item.title)}</h3><p>${e(item.name)} · ${e(item.location)} · ${e(state.modes[item.mode])}</p></div>${statusPill(item.state)}</div>
    <p>${e(item.description)}</p><div class="row-actions">
      ${item.documents.map(doc => '<a class="button outline" href="/api/media/' + e(doc.id) + '" target="_blank" rel="noopener">' + e(doc.kind[0].toUpperCase() + doc.kind.slice(1)) + '</a>').join('')}
      ${!item.documents.length ? '<span class="form-note">No verification documents attached.</span>' : ''}
    </div><div class="row-actions"><button class="button dark" data-review-listing="${e(item.id)}" data-state="approved">Approve</button>
      <button class="button danger" data-review-listing="${e(item.id)}" data-state="rejected">Request changes</button></div></article>`).join('') : empty('All caught up', 'New listings will appear here when submitted.')}
  </div>`;
}

async function renderBooking(id, ticket) {
  const workspace = await api('workspace');
  if (ticket !== state.routeTicket) return;
  const booking = workspace.bookings.find(item => item.id === id);
  if (!booking) throw new Error('This booking is unavailable.');
  const incoming = booking.provider_id === state.user.id;
  const canCancel = ['requested', 'confirmed'].includes(booking.status) && booking.start_date >= state.today;
  const canConfirm = incoming && booking.status === 'requested' && booking.start_date >= state.today;
  const canComplete = incoming && booking.status === 'confirmed' && booking.end_date <= state.today;
  const actions = [
    canConfirm ? ['confirmed', 'Approve request', 'dark'] : null,
    canConfirm ? ['declined', 'Decline', 'danger'] : null,
    canComplete ? ['completed', 'Mark complete', 'dark'] : null,
    canCancel ? ['cancelled', 'Cancel booking', 'outline'] : null
  ].filter(Boolean);
  view.innerHTML = backLink('workspace', 'Back to dashboard') +
    `<div class="view-header"><p class="eyebrow section-kicker">BOOKING ${e(booking.id.slice(0, 8).toUpperCase())}</p><h1>${e(booking.title)}</h1>${statusPill(booking.status)}</div>
    <div class="detail-grid">
      <div class="stack">
        <div class="paper stack"><h2>Trip details</h2><p>${e(dates(booking.start_date, booking.end_date))} · ${booking.passengers} ${booking.passengers === 1 ? 'passenger' : 'passengers'}</p>
        <p class="form-note">${e(state.modes[booking.mode])} ${incoming ? '· Requested by ' + e(booking.requester) : booking.provider ? '· Provider: ' + e(booking.provider) : '· Sample booking'}</p>
        ${booking.itinerary ? '<div><h3>Itinerary</h3><p class="form-note text-lines">' + e(booking.itinerary) + '</p></div>' : ''}
        <p class="price-line"><span>Booking total</span><strong>${money(booking.amount)}</strong></p>
        ${booking.deposit ? '<p class="form-note">Security deposit quoted by the owner: ' + money(booking.deposit) + '</p>' : ''}
        ${actions.length ? '<div class="row-actions">' + actions.map(([status, label, variant]) => '<button class="button ' + variant + '" data-booking="' + e(id) + '" data-status="' + status + '">' + label + '</button>').join('') + '</div>' : ''}
        </div>
        ${!incoming && booking.status === 'completed' ? '<form class="paper form-stack" id="review-form"><h2>Your review</h2>' +
          field('rating', 'Rating', '<select data-name>' + [5, 4, 3, 2, 1].map(rating => option(rating, rating + ' / 5', booking.rating || 5)).join('') + '</select>') +
          field('review', 'Review', '<textarea data-name minlength="3" maxlength="1000" required>' + e(booking.review) + '</textarea>') +
          formError + '<button class="button primary" type="submit">Save review</button></form>' : ''}
      </div>
      ${booking.provider_id ? '<div class="paper stack"><h2>Messages</h2><div id="conversation" class="conversation"><p class="form-note">Loading messages…</p></div>' +
      '<form id="message-form" class="form-stack">' + field('message', 'Message', '<textarea data-name maxlength="1500" required></textarea>') +
      formError + '<button class="button primary" type="submit">Send message</button></form></div>' : ''}
    </div>`;
  const messageForm = $('#message-form');
  const conversation = $('#conversation');
  async function refreshMessages() {
    const messages = await api('bookings/' + id + '/messages');
    if (ticket !== state.routeTicket) return;
    conversation.innerHTML = messages.length ? messages.map(message => '<div class="tile ' + (message.author_id === state.user.id ? 'own-msg' : '') + '"><strong>' + e(message.name) +
      '</strong><p class="text-lines">' + e(message.body) + '</p></div>').join('') : '<p class="form-note">No messages yet.</p>';
  }
  if (messageForm) {
    refreshMessages().catch(error => { conversation.textContent = error.message; });
    handleForm(messageForm, async (data, form) => {
      await api('bookings/' + id + '/messages', { method: 'POST', data });
      form.reset();
      await refreshMessages();
    });
  }
  const reviewForm = $('#review-form');
  if (reviewForm) handleForm(reviewForm, async data => {
    await api('bookings/' + id + '/review', { method: 'POST', data });
    toast('Review saved.');
  });
}

function fileField(kind, label, required = false) {
  return field(kind, label, '<input data-name type="file" accept="' +
    (kind === 'photo' ? 'image/jpeg,image/png' : 'application/pdf,image/jpeg,image/png') + '"' + (required ? ' required' : '') + '>');
}
function encodeFile(file) {
  if (file.size > 4_194_304) throw new Error('Each document can be up to 4 MB.');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('One of the files could not be read.'));
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.readAsDataURL(file);
  });
}

async function renderEditor(route, id, ticket) {
  const editing = route === 'edit';
  let item;
  if (editing) {
    const workspace = await api('workspace');
    item = workspace.listings.find(listing => listing.id === id);
    if (ticket !== state.routeTicket) return;
    if (!item) throw new Error('This listing is unavailable.');
  }
  const driver = item?.mode === 'driver' || route === 'new-driver';
  if (driver && state.user.role !== 'driver') throw new Error('Sign in with a driver account to publish a driver profile.');
  const owner = state.user.role === 'owner';
  const label = driver ? 'Driver profile' : 'Vehicle listing';
  const required = !state.demo && !editing;
  const mode = item?.mode || (driver ? 'driver' : 'chauffeur');
  const use = ({ drivers: 'rental', mixed: 'mixed' })[item?.audience] || mode;
  const vehicleTypes = owner ? [
    ['chauffeur', 'Offer my vehicle with a driver'], ['self', 'Offer it for self-drive'],
    ['both', 'Offer it with or without a driver'], ['rental', 'Rent it to approved drivers only'],
    ['mixed', 'Offer rides and rent to approved drivers']
  ] : [['chauffeur', 'Offer my vehicle with me as driver']];
  view.innerHTML = backLink('workspace', 'Back to dashboard') + `
  <div class="view-header"><p class="eyebrow section-kicker">${e(roleLabel[state.user.role].toUpperCase())} ONBOARDING</p><h1>${label}</h1>
    <p>Submit your details for review. Approved listings can be enabled or paused from your dashboard.</p></div>
  <form class="paper editor form-stack" id="listing-form">
    <div class="form-grid">
      ${field('title', driver ? 'Display name' : 'Vehicle name', '<input data-name required minlength="3" maxlength="70" value="' + e(item?.title || (driver ? state.user.name : '')) + '" placeholder="' + (driver ? 'Your public driver name' : 'Make and model') + '">')}
      ${field('location', 'Base location', '<select data-name required>' + locationOptions(item?.location, 'Choose a location') + '</select>')}
      ${driver ? '' : field('use', 'How will you list this vehicle?', '<select data-name>' + vehicleTypes.map(([val, text]) => option(val, text, use)).join('') + '</select>')}
      ${driver ? '' : field('category', 'Vehicle type', '<select data-name>' + categoryOptions(item?.category) + '</select>')}
      ${driver ? '' : field('seats', 'Passenger capacity', '<input data-name type="number" min="1" max="16" required value="' + (item?.seats || 4) + '">')}
      ${driver ? '' : field('transmission', 'Transmission', '<select data-name>' + ['Automatic', 'Manual'].map(val => option(val, val, item?.transmission)).join('') + '</select>')}
      ${field('rate', 'Daily price (LKR)', '<input data-name type="number" min="100" max="2000000" required value="' + (item?.rate || '') + '">')}
      ${driver ? '' : field('deposit', 'Security deposit (LKR)', '<input data-name type="number" min="0" max="2000000" value="' + (item?.deposit || 0) + '">')}
    </div>
    ${driver ? '' : '<label class="checkbox"><input name="ac" type="checkbox" ' + ((!item || item.ac) ? 'checked' : '') + '> Air conditioning</label>'}
    ${field('description', driver ? 'Experience, languages and tours' : 'Details, mileage and rental conditions', '<textarea data-name required minlength="12" maxlength="1200">' + e(item?.description) + '</textarea>')}
    <div class="form-grid">
      ${driver ? fileField('licence', 'Driving licence', required) : fileField('registration', 'Vehicle registration', required) + fileField('insurance', 'Insurance document', required)}
      ${fileField('photo', driver ? 'Public profile photo (optional)' : 'Public vehicle photo (optional)')}
    </div>
    <p class="form-note">Verification documents are visible to you and the review team. Use PDF, JPEG or PNG files up to 4 MB each.${state.demo ? ' Verification documents can be skipped in demo mode.' : ''}${editing ? ' Leave an upload blank to retain the existing file.' : ''}</p>
    ${formError}<div class="form-actions"><button class="button primary" type="submit">Submit for review</button></div>
  </form>`;
  handleForm($('#listing-form'), async data => {
    const selected = ({ rental: 'self', mixed: 'both' })[data.use] || data.use;
    const files = driver ? ['licence', 'photo'] : ['registration', 'insurance', 'photo'];
    const documents = [];
    for (const kind of files) if (data[kind]?.size) documents.push({ kind, base64: await encodeFile(data[kind]) });
    for (const kind of files) delete data[kind];
    await api('listings' + (editing ? '/' + id : ''), {
      method: editing ? 'PATCH' : 'POST',
      data: { ...data, mode: driver ? 'driver' : selected, audience: ({ rental: 'drivers', mixed: 'mixed' })[data.use] || 'all', ac: Boolean(data.ac), documents }
    });
    toast('Submitted for review.');
    routeTo('workspace');
  });
}

const tripTemplates = {
  airport: { title: 'Airport transfer', start: 'Bandaranaike Airport', days: 1 },
  transfer: { title: 'Point-to-point trip', days: 1 },
  day: { title: 'Day tour', days: 1 },
  multi: { title: 'Multi-day tour', days: 3 }
};
let itineraryType = '';
function drawItinerary() {
  const plan = state.plan;
  const row = (day, i) => `<div class="tile day-row" data-day="${i}">
    <div class="tile-head"><h3>Day ${i + 1}</h3>${plan.days.length > 1 ? '<button class="button text" type="button" data-remove-day="' + i + '">Remove</button>' : ''}</div>
    <div class="form-grid">
      ${field('from', 'From', '<select data-name>' + locationOptions(day.from, 'Select a location') + '</select>')}
      ${field('to', 'To', '<select data-name>' + locationOptions(day.to, 'Select a destination') + '</select>')}
    </div>
    ${value('note', 'Plans or stops (optional)', day.note)}
  </div>`;
  view.innerHTML = backLink('', 'Back to home') + `<header class="view-header"><p class="eyebrow section-kicker">MAKE IT YOUR ROUTE</p>
    <h1>${tripTemplates[itineraryType]?.title || 'Plan your <em>trip.</em>'}</h1><p>Add your stops day by day, then find a vehicle for your route.</p></header>
    <div class="itinerary-grid">
      <section class="stack" aria-label="Itinerary days">${plan.days.map(row).join('')}
        <div class="form-actions"><button class="button outline" data-action="add-day" ${plan.days.length >= 30 ? 'disabled' : ''}>${icon('plus')} Add another day</button></div>
      </section>
      <aside class="paper stack itinerary-summary"><h2>Trip summary</h2>
        <div id="trip-summary"></div>
        ${field('trip-passengers', 'Passengers', '<select data-name>' + seatOptions(plan.passengers) + '</select>')}
        ${field('trip-category', 'Vehicle preference', '<select data-name>' + categoryOptions(plan.category, true) + '</select>')}
        <div class="form-actions"><button class="button primary" data-action="plan-search">Find vehicles</button><button class="button outline" data-action="save-plan">Save draft</button></div>
      </aside>
    </div>`;
  $$('[data-day] input', view).forEach(input => { input.maxLength = 140; });
  updatePlanSummary();
}
function updatePlanSummary() {
  const summary = $('#trip-summary');
  const days = state.plan.days.filter(day => day.from || day.to);
  summary.innerHTML = days.length ? '<ol class="trip-stops">' + days.map(day => '<li>' + [day.from, day.to].filter(Boolean).map(e).join(' → ') + '</li>').join('') + '</ol>'
    : '<p class="form-note">Choose your first stop to see your route.</p>';
}
async function renderItinerary(ticket, type) {
  if (state.user && !hasPlan()) {
    const remote = await api('itinerary');
    if (ticket !== state.routeTicket) return;
    if (remote.plan) state.plan = remote.plan;
  }
  itineraryType = Object.hasOwn(tripTemplates, type) ? type : '';
  if (itineraryType && !hasPlan()) {
    const template = tripTemplates[itineraryType];
    state.plan.days[0].from = template.start || '';
    while (state.plan.days.length < template.days) state.plan.days.push({ from: '', to: '', note: '' });
  }
  drawItinerary();
}

let rideUnderlay;
let closingRide;
let closeRequested = false;
function openRidePanel(underlay) {
  closeRequested = false;
  rideUnderlay = underlay;
  rideDialog.classList.remove('is-closing');
  rideBody.innerHTML = '<div class="ride-loading" role="status"><h2 id="ride-title">Loading ride…</h2></div>';
  $('.ride-dialog-bar span', rideDialog).textContent = 'Ride details';
  if (!rideDialog.open) {
    document.documentElement.classList.add('ride-panel-open');
    rideDialog.showModal();
  }
  rideBody.scrollTop = 0;
  scheduleScene();
}
function hideRidePanel() {
  if (!rideDialog.open) return;
  if (closingRide) return closingRide;
  const close = () => {
    rideDialog.close();
    rideDialog.classList.remove('is-closing');
    document.documentElement.classList.remove('ride-panel-open');
    closeRequested = false;
    scheduleScene();
  };
  if (reducedMotion.matches) return close();
  rideDialog.classList.add('is-closing');
  closingRide = new Promise(resolve => {
    setTimeout(() => {
      if (rideDialog.classList.contains('is-closing')) close();
      closingRide = null;
      resolve();
    }, 245);
  });
  return closingRide;
}
function closeRideRoute() {
  if (closeRequested || rideDialog.classList.contains('is-closing')) return;
  closeRequested = true;
  if (history.state?.ceylonRide) history.back();
  else routeTo('vehicles');
}
function showView() {
  landing.hidden = true;
  view.hidden = false;
  document.body.classList.add('inner-page');
  header.classList.remove('is-scrolled');
  window.scrollTo({ top: 0, behavior: 'instant' });
  scheduleScene();
}
function showLanding(anchor, { keepPosition = false, instant = false } = {}) {
  const returning = landing.hidden;
  landing.hidden = false;
  view.hidden = true;
  document.body.classList.remove('inner-page');
  measureHero();
  scheduleScene();
  if (keepPosition) return;
  const behavior = instant || returning || reducedMotion.matches ? 'instant' : 'smooth';
  if (anchor) document.getElementById(anchor)?.scrollIntoView({ behavior });
  else window.scrollTo({ top: 0, behavior });
  if (anchor !== 'partners' || !$('#fleet-grid .ride-card')) renderFleet();
}
function closeMenu() {
  $('#mobile-nav').hidden = true;
  $('#menu-button').setAttribute('aria-expanded', 'false');
}
async function renderRoute() {
  const ticket = ++state.routeTicket;
  const [route = '', id = ''] = location.hash.slice(1).split('/');
  closeMenu();
  if (route === 'ride') {
    const entry = history.state;
    const fromLanding = entry?.ceylonRide && !landing.hidden && landingRoutes.has(entry.from);
    if (!fromLanding) showLanding('vehicles', { instant: true });
    openRidePanel(fromLanding ? entry.from : 'vehicles');
    try { await renderRide(id, ticket); }
    catch (error) {
      if (ticket === state.routeTicket) {
        rideBody.innerHTML = '<div class="empty" role="status"><h2 id="ride-title">Ride unavailable</h2><p>' +
          e(error.message) + '</p><button class="button outline" type="button" data-action="close-ride">Back to rides</button></div>';
      }
    }
    return;
  }
  const keepPosition = rideDialog.open && rideUnderlay === route;
  if (rideDialog.open) {
    await hideRidePanel();
    if (ticket !== state.routeTicket) return;
  }
  if (landingRoutes.has(route) || route === 'main') return showLanding(route === 'main' ? '' : route, { keepPosition });
  showView();
  view.replaceChildren();
  const loading = setTimeout(() => {
    if (ticket === state.routeTicket) view.innerHTML = '<p class="subdued" role="status">Loading…</p>';
  }, 180);
  try {
    if (route === 'itinerary') return await renderItinerary(ticket, id);
    if (route === 'signin' || route === 'signup') {
      if (state.user) return routeTo('workspace');
      return renderAuth(route === 'signup');
    }
    if (['workspace', 'booking', 'edit', 'new-driver', 'new-vehicle', 'availability'].includes(route)) {
      if (!state.user) {
        state.intent = { next: route + (id ? '/' + id : ''), role: route === 'new-driver' ? 'driver' : route === 'new-vehicle' ? 'owner' : 'traveller' };
        return routeTo('signin');
      }
      if (route === 'workspace') return await renderWorkspace(ticket);
      if (route === 'booking') return await renderBooking(id, ticket);
      if (!['driver', 'owner'].includes(state.user.role)) throw new Error('Use a driver or vehicle owner account to create a listing.');
      if (route === 'availability') return await renderAvailability(id, ticket);
      return await renderEditor(route, id, ticket);
    }
    throw new Error('The requested page could not be found.');
  } catch (error) {
    if (ticket === state.routeTicket) view.innerHTML = empty('Page unavailable', error.message, '<a class="button outline" href="#">Back to home</a>');
  } finally {
    clearTimeout(loading);
    if (ticket === state.routeTicket && !reducedMotion.matches) {
      view.animate([{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }],
        { duration: 280, easing: 'cubic-bezier(.22,.61,.36,1)' });
    }
  }
}

const assistant = $('#trip-assistant');
const chat = $('#assistant-chat');
const example = $('#assistant-example');
const preview = $('#assistant-summary');
const applyTrip = $('#assistant-apply');
const messageInput = $('#assistant-form').elements.message;
let tripDraft = {};

function chatLine(text, traveller = false) {
  const line = document.createElement('p');
  line.textContent = text;
  if (traveller) line.className = 'traveller';
  chat.append(line);
  chat.scrollTop = chat.scrollHeight;
}

function clearConversation() {
  tripDraft = {};
  chat.replaceChildren();
  messageInput.value = '';
  preview.hidden = true;
  example.hidden = false;
  example.textContent = 'From Colombo to Kandy via Sigiriya tomorrow for 3 days, 4 people, sedan with a driver.';
  chatLine('Tell me your pickup, stops, dates and group size. Try this example or write your own.');
}

function readMessage() {
  const message = messageInput.value.trim();
  if (!message) return;
  chatLine(message, true);
  example.hidden = true;
  messageInput.value = '';
  messageInput.focus();
  try {
    const next = parseTrip(message, tripDraft, state);
    if (JSON.stringify(next) === JSON.stringify(tripDraft)) {
      chatLine('I couldn’t find new details. Try a pickup such as Colombo, a date like 15 March, or “4 passengers”.');
      return;
    }
    tripDraft = next;
  } catch (error) {
    chatLine(error.message);
    return;
  }
  const { route, start, end, passengers, mode, category, duration } = tripDraft;
  const missing = [];
  if (!route) missing.push('pickup location');
  if (!start) missing.push('start date');
  if (!end && !duration) missing.push('return date or trip length');
  if (!passengers) missing.push('passenger count');
  const summary = [
    route?.join(' → '),
    start && end ? dates(start, end) : start ? niceDate(start) : duration && duration + ' days',
    passengers && passengers + (passengers === 1 ? ' passenger' : ' passengers'),
    category, state.modes[mode]
  ];
  $('#assistant-details').textContent = summary.filter(Boolean).join('\n');
  preview.hidden = false;
  applyTrip.disabled = Boolean(missing.length);
  applyTrip.textContent = hasPlan() && route?.length > 1 ? 'Replace itinerary and fill form' : 'Fill booking form';
  chatLine(missing.length ? 'Please add your ' + missing.join(', ') + '.' :
    'Check the preview. You can send changes like “5 passengers” or “self-drive” before filling the form.');
}

$('#describe-trip').onclick = () => {
  if (!chat.children.length) clearConversation();
  assistant.showModal();
  scheduleScene();
};
$('#assistant-close').onclick = () => assistant.close();
assistant.onclose = scheduleScene;
$('#assistant-reset').onclick = clearConversation;
example.onclick = () => {
  messageInput.value = example.textContent;
  readMessage();
};
$('#assistant-form').onsubmit = event => {
  event.preventDefault();
  readMessage();
};
messageInput.onkeydown = event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    readMessage();
  }
};
applyTrip.onclick = () => {
  const { route, start, end, passengers, mode, category } = tripDraft;
  resetFleet();
  state.bookingDraft = null;
  state.mode = mode || '';
  state.category = category || '';
  if (route.length > 1) {
    state.plan = { passengers, category: state.category, days: [
      { from: route[0], to: route.at(-1), note: route.length > 2 ? 'Via ' + route.slice(1, -1).join(', ') : '' }
    ] };
  }
  const form = searchForm.elements;
  form.location.value = route[0];
  form.start.value = start;
  form.end.value = end;
  form.passengers.value = passengers;
  updateDateMinimum(searchForm);
  state.search = Object.fromEntries(new FormData(searchForm));
  state.expanded = true;
  assistant.close();
  renderFleet();
  searchForm.scrollIntoView({ block: 'center' });
};

searchForm.addEventListener('submit', event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(searchForm));
  if (Boolean(data.start) !== Boolean(data.end)) return setError(searchForm, 'Choose both dates to search for availability.');
  if (tripDays(data.start, data.end) > 90) return setError(searchForm, 'Choose a trip of up to 90 days.');
  setError(searchForm);
  setSearch(data);
});
searchForm.elements.start.addEventListener('change', () => updateDateMinimum(searchForm));
$('#ac-filter').addEventListener('change', event => { state.ac = event.target.checked; renderFleet(); });
$('#sort').addEventListener('change', event => { state.sort = event.target.value; renderFleet(); });
$('#menu-button').addEventListener('click', () => {
  const nav = $('#mobile-nav');
  nav.hidden = !nav.hidden;
  $('#menu-button').setAttribute('aria-expanded', String(!nav.hidden));
});
document.addEventListener('keydown', event => { if (event.key === 'Escape') closeMenu(); });
rideDialog.addEventListener('cancel', event => {
  event.preventDefault();
  closeRideRoute();
});
rideDialog.addEventListener('click', event => {
  if (event.target !== rideDialog) return;
  const bounds = rideDialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closeRideRoute();
});
addEventListener('scroll', queueParallax, { passive: true });
addEventListener('resize', measureHero, { passive: true });
$('#rotation-toggle').addEventListener('click', () => {
  paused = !paused;
  updateRotationControl();
  scheduleScene();
});
function onSceneAnimationEnd(event) {
  if (event.target === scenes[sceneNumber] && event.animationName === 'scene-wipe') finishSceneChange();
}
hero.addEventListener('animationend', onSceneAnimationEnd);
hero.addEventListener('animationcancel', onSceneAnimationEnd);
document.addEventListener('visibilitychange', scheduleScene);
reducedMotion.addEventListener('change', () => {
  paused = reducedMotion.matches;
  if (paused) finishSceneChange();
  updateRotationControl();
  scheduleScene();
  queueParallax();
});
view.addEventListener('input', event => {
  const target = event.target;
  const day = target.closest('[data-day]');
  if (day) state.plan.days[Number(day.dataset.day)][target.name] = target.value;
  else if (target.name === 'trip-passengers') state.plan.passengers = Number(target.value);
  else if (target.name === 'trip-category') state.plan.category = target.value;
  else return;
  updatePlanSummary();
});

function partnerStart(role) {
  const next = role === 'driver' ? 'new-driver' : 'new-vehicle';
  if (state.user) return routeTo(next);
  state.intent = { role, next };
  routeTo('signup');
}
async function handleAction(action) {
  if (action === 'close-ride') return closeRideRoute();
  if (action === 'saved') {
    state.savedOnly = true;
    state.expanded = true;
    closeMenu();
    return searchFleet();
  }
  if (action === 'all') {
    if (state.savedOnly) state.savedOnly = false;
    else if (state.expanded) resetFleet();
    else state.expanded = true;
    return searchFleet();
  }
  if (action === 'reset') { resetFleet(); return renderFleet(); }
  if (action === 'retry') return renderFleet();
  if (action === 'logout') {
    await api('logout', { method: 'POST' });
    clearConversation();
    state.user = null;
    state.intent = null;
    state.bookingDraft = null;
    state.plan = blankPlan();
    saveLocal('plan', null);
    renderAccount();
    resetFleet();
    return routeTo('');
  }
  if (action === 'driver-rentals') {
    resetFleet();
    state.mode = 'self';
    state.expanded = true;
    state.rentals = true;
    return searchFleet();
  }
  if (action === 'add-day') {
    const last = state.plan.days.at(-1);
    if (state.plan.days.length < 30) state.plan.days.push({ from: last.to || last.from, to: '', note: '' });
    return drawItinerary();
  }
  if (action === 'save-plan' || action === 'plan-search') {
    if (state.user) await api('itinerary', { method: 'PUT', data: state.plan });
    else saveLocal('plan', state.plan);
    if (action === 'save-plan') return toast('Itinerary draft saved.');
    resetFleet();
    state.mode = 'chauffeur';
    state.category = state.plan.category;
    const first = state.plan.days.find(day => day.from || day.to);
    return setSearch({ location: first?.from || first?.to || '', passengers: state.plan.passengers });
  }
}

document.addEventListener('click', async event => {
  const link = event.target.closest('a[href^="#"]');
  if (link && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
    event.preventDefault();
    const hash = link.getAttribute('href').slice(1);
    if (hash === 'main') {
      const main = $('#main');
      main.tabIndex = -1;
      main.focus({ preventScroll: true });
      main.scrollIntoView();
      return;
    }
    if (hash.startsWith('ride/')) return routeTo(hash, { ceylonRide: true, from: location.hash.slice(1) });
    return routeTo(hash);
  }
  const button = event.target.closest('button');
  if (!button) return;
  const { scene, mode, category, favorite, pickup, partner, action, removeDay, listingToggle, reviewListing, booking, status, dateBlock } = button.dataset;
  if (scene !== undefined) {
    paused = true;
    updateRotationControl();
    return showScene(Number(scene));
  }
  if (mode !== undefined) {
    state.mode = mode;
    state.category = '';
    state.savedOnly = false;
    state.rentals = false;
    renderFleet();
    $$('[data-mode]').find(item => item.dataset.mode === mode)?.focus();
    return;
  }
  if (category !== undefined) {
    state.category = category;
    state.savedOnly = false;
    renderFleet();
    $$('[data-category]').find(item => item.dataset.category === category)?.focus();
    return;
  }
  if (favorite) {
    const saved = !state.favorites.has(favorite);
    if (saved) state.favorites.add(favorite);
    else state.favorites.delete(favorite);
    saveLocal('favorites', [...state.favorites]);
    button.setAttribute('aria-pressed', String(saved));
    button.setAttribute('aria-label', saved ? 'Remove saved ride' : 'Save ride');
    if (state.savedOnly && !saved) renderFleet();
    return;
  }
  if (pickup) {
    resetFleet();
    return setSearch({ location: pickup });
  }
  if (partner) return partnerStart(partner);
  if (removeDay !== undefined) {
    state.plan.days.splice(Number(removeDay), 1);
    return drawItinerary();
  }
  if (!(action || listingToggle || reviewListing || booking || dateBlock)) return;
  button.disabled = true;
  try {
    if (action) return await handleAction(action);
    if (listingToggle) {
      await api('listings/' + listingToggle, { method: 'PATCH', data: { active: button.dataset.active === 'true' } });
      toast('Listing updated.');
    }
    if (reviewListing) {
      await api('admin/listings/' + reviewListing, { method: 'PATCH', data: { state: button.dataset.state } });
      toast('Review decision saved.');
    }
    if (booking) {
      await api('bookings/' + booking, { method: 'PATCH', data: { status } });
      toast('Booking updated.');
    }
    if (dateBlock) {
      await api('listings/' + button.dataset.listing + '/availability/' + dateBlock, { method: 'DELETE' });
      toast('Dates reopened.');
    }
    await renderRoute();
  } catch (error) { toast(error.message); }
  finally { button.disabled = false; }
});

try {
  Object.assign(state, await api('bootstrap'));
  renderAccount();
  fillIcons(document);
  renderSearchControls();
  $('#pickup').innerHTML = locationOptions('', 'Any pickup point');
  $('#passengers').innerHTML = option('', 'Any group size', '') + seatOptions('');
  searchForm.elements.start.min = state.today;
  searchForm.elements.end.min = state.today;
  $('#year').textContent = state.today.slice(0, 4);
  updateRotationControl();
  addEventListener('hashchange', renderRoute);
  await renderRoute();
} catch (error) {
  $('#fleet-grid').innerHTML = empty('CeylonDrive could not connect', error.message, '<a class="button outline" href="/">Try again</a>');
}
