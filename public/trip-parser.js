const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const numbers = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen'.split(' ');
const day = 86400000;
const iso = time => new Date(time).toISOString().slice(0, 10);

function calendarDate(year, month, date, earliest) {
  const y = year || Number(earliest.slice(0, 4));
  const stamp = Date.UTC(y, month, date);
  if (new Date(stamp).getUTCMonth() !== month || date < 1) throw Error('Please check that calendar date.');
  if (!year && iso(stamp) < earliest) return calendarDate(y + 1, month, date, earliest);
  return iso(stamp);
}

function readDates(text, today) {
  const results = [];
  const normalized = text.replace(/(\d+)(st|nd|rd|th)\b/g, '$1')
    .replace(/\b(\d{1,2})\s*(?:to|through|until|[-–])\s*(\d{1,2})\s+([a-z]+)\b/g,
      (all, first, last, name) => months.includes(name.slice(0, 3)) ? first + ' ' + name + ' to ' + last + ' ' + name : all);
  const pattern = /\b(?:(\d{4})-(\d{2})-(\d{2})|(today|tomorrow)|(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2}))(?:,?\s+(20\d\d))?\b/gi;
  for (const match of normalized.matchAll(pattern)) {
    const [, year, month, date, relative, before, name, prefix, after, explicit] = match;
    if (relative) results.push(iso(Date.parse(today) + (relative === 'today' ? 0 : day)));
    else {
      const index = month ? Number(month) - 1 : months.indexOf(name || prefix);
      const tail = normalized.slice(match.index + match[0].length);
      const range = prefix && tail.match(/^\s*(?:to|through|until|[-–])\s*(\d{1,2})(?:,?\s+(20\d\d))?\b/);
      const y = Number(year || explicit || range?.[2]);
      results.push(calendarDate(y, index, Number(date || before || after), results[0] || today));
      if (range && !months.includes(tail.slice(range[0].length).trim().slice(0, 3))) {
        results.push(calendarDate(Number(results[0].slice(0, 4)), index, Number(range[1]), today));
      }
    }
  }
  return results;
}

export function parseTrip(message, draft, { locations, today }) {
  const text = message.toLowerCase().replace(/\b[a-z]+\b/g, word => numbers.includes(word) ? String(numbers.indexOf(word)) : word);
  const next = { ...draft };
  const aliases = new Map(locations.map(place => [place.toLowerCase(), place]));
  for (const name of ['colombo airport', 'bandaranaike international airport', 'cmb', 'airport']) aliases.set(name, 'Bandaranaike Airport');
  const places = [...aliases.keys()].sort((a, b) => b.length - a.length);
  const matches = [...text.matchAll(new RegExp('\\b(' + places.join('|') + ')\\b', 'g'))];
  const route = matches.map(m => aliases.get(m[0]));
  if (route.length) {
    const via = matches.findIndex(match => /\bvia\s*$/.test(text.slice(0, match.index)));
    if (via >= 2) route.push(...route.splice(via - 1, 1));
    const from = text.match(/\b(?:from|pickup at|pick up at|starting in)\s+(?:the )?([a-z ]+)/);
    const pickup = from && places.find(place => from[1].trim().startsWith(place));
    if (pickup && route[0] !== aliases.get(pickup)) route.unshift(...route.splice(route.indexOf(aliases.get(pickup)), 1));
    if (next.route?.length && /^(?:to|then|via|add)\b/.test(text)) next.route = [...next.route, ...route];
    else next.route = route;
  }
  const counts = [...text.matchAll(/\b(\d+)\s*(?:people|persons?|passengers?|travell?ers?|adults?|children|kids?|pax|guests?)\b/g)];
  const group = text.match(/(?:group of|family of|there are|we are)\s+(\d+)\b/) ||
    text.match(/\bfor\s+(\d{1,2})(?=\s*(?:$|[,.]|people|from|with|on\b))/) || text.match(/^\s*(\d+)\s*$/);
  if (counts.length) next.passengers = counts.reduce((sum, match) => sum + Number(match[1]), 0);
  else if (group) next.passengers = Number(group[1]);
  else if (/\b(solo|just me)\b/.test(text)) next.passengers = 1;
  if (next.passengers !== undefined && !(next.passengers >= 1 && next.passengers <= 16)) throw Error('Choose a group size from 1 to 16.');
  if (/\b(self[- ]?drive|without (?:a )?driver|no driver|drive myself)\b/.test(text)) next.mode = 'self';
  else if (/\b(driver only|only a driver|just a driver)\b/.test(text)) next.mode = 'driver';
  else if (/\b(driver|chauffeur|chauffeured)\b/.test(text)) next.mode = 'chauffeur';
  const vehicle = text.match(/\b(suv|van|minibus|sedan|car|4[x×]4)\b/);
  if (vehicle) next.category = { suv: 'SUV', van: 'Van', minibus: 'Minibus', sedan: 'Sedan', car: '', '4x4': '4×4', '4×4': '4×4' }[vehicle[1]];
  if (next.mode === 'driver' || /any vehicle/.test(text)) next.category = '';
  const dates = readDates(text, today);
  const duration = text.match(/\b(\d+)[ -]*(day|night)s?\b/);
  if (dates.length > 2) throw Error('Please give just the pickup and return dates.');
  if (dates.length === 1 && draft.start && (!draft.end || /return|until|end/.test(text)) && !duration) {
    next.end = dates[0];
    delete next.duration;
  } else if (dates.length) {
    [next.start, next.end] = dates;
    if (next.end) delete next.duration;
  }
  if (duration && dates.length < 2) next.duration = Number(duration[1]) + Number(duration[2] === 'night');
  if (next.duration !== undefined && (next.duration < 1 || next.duration > 90)) throw Error('Trips can last 1 to 90 days.');
  if (next.start && next.duration) next.end = iso(Date.parse(next.start) + (next.duration - 1) * day);
  if (next.start && next.start < today) throw Error('Please choose a pickup date from today onward.');
  if (next.end && (next.end < next.start || Date.parse(next.end) - Date.parse(next.start) >= 90 * day)) throw Error('Check the return date. Trips can last 1 to 90 days.');
  return next;
}
