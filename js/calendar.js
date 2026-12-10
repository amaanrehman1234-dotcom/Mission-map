// F2 Google Calendar events.list -> Event[]; cache mm.events; stale on failure.
const API = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const localDay = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };

export function fromApi(json) {
  return (json?.items || []).filter(i => i.status !== 'cancelled' && i.start).map(i => {
    const allDay = !i.start.dateTime;
    const t = o => (allDay ? localDay(o.date) : Date.parse(o.dateTime));
    const start = t(i.start);
    const e = { id: i.id, title: i.summary || '(no title)', start, end: i.end ? t(i.end) : start, allDay };
    if (i.location) e.location = i.location;
    return e;
  });
}

export async function loadEvents(now, deps = {}) {
  const store = deps.storage ?? globalThis.localStorage;
  const f = deps.fetch ?? globalThis.fetch;
  const cached = () => { try { return JSON.parse(store?.getItem('mm.events')) || []; } catch { return []; } };
  const stale = code => ({ events: cached(), stale: true, code });
  const token = deps.token?.();
  if (!token) return stale('noauth');
  const d = new Date(now);
  const min = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const max = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7);
  const events = [];
  try {
    let page = '';
    for (let n = 0; n < 2; n++) {
      const q = new URLSearchParams({ singleEvents: 'true', orderBy: 'startTime', timeMin: min.toISOString(), timeMax: max.toISOString(), maxResults: '250' });
      if (page) q.set('pageToken', page);
      const r = await f(`${API}?${q}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) return stale(r.status === 401 ? 401 : 'http');
      const j = await r.json();
      events.push(...fromApi(j));
      if (!(page = j.nextPageToken)) break;
    }
  } catch { return stale('net'); }
  try { store?.setItem('mm.events', JSON.stringify(events)); } catch {}
  return { events, stale: false };
}
