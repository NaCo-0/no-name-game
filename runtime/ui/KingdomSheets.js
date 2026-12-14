/** Research Center + Embassy (donated troops). */
import { getToken, ApiError } from '../../src/api.js';

async function request(method, path, body) {
  const headers = { Authorization: `Bearer ${getToken()}` };
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(path, { method, headers, body: body && JSON.stringify(body), cache: 'no-store' });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new ApiError(res.status, data?.message || 'request failed', data || {});
  return data;
}
export const startResearch = (id) => request('POST', '/api/game/research', { id });
export const donateTroops = (playerId, troops) => request('POST', '/api/game/donate', { playerId, troops });
const getRoom = (id) => request('GET', `/api/game/embassy/${id}`);

export function createKingdomUI({ React, Icon, troopName, fmt, fmtTime, socialApi }) {
  const e = React.createElement;
  const { useState, useEffect } = React;
  const useSecond = () => {
    const [, set] = useState(0);
    useEffect(() => { const iv = setInterval(() => set((n) => n + 1), 1000); return () => clearInterval(iv); }, []);
  };
  const sheet = (title, onClose, ...body) => e('div', { className: 'overlay open', onClick: (ev) => { if (ev.target === ev.currentTarget) onClose(); } },
    e('div', { className: 'sheet', style: { maxHeight: '82vh', overflowY: 'auto' } },
      e('div', { className: 'sheet-head' }, e('div', { className: 'sheet-title' }, e('div', { className: 'icon-wrap' }, window.__artIcon ? window.__artIcon(/^Research/.test(title) ? 'bld:research' : 'bld:alliance', /^Research/.test(title) ? 'scroll' : 'alliance') : null), e('h2', null, title)),
        e('button', { className: 'close-btn', onClick: onClose }, Icon('close'))),
      ...body));
  const row = (key, left, right) => e('div', { key, className: 'prod-row' }, e('div', { style: { minWidth: 0, flex: 1 } }, left), right);
  const button = (label, onClick, disabled) => e('button', { className: 'action-btn primary', style: { flex: '0 0 auto' }, disabled, onClick }, label);

  function ResearchSheet({ research, resources, serverNow, onClose, onStart, onUpgradeCenter }) {
    useSecond();
    const [branch, setBranch] = useState('military');
    if (!research) return null;
    const cur = research.current;
    return sheet('Research Center · Lv ' + research.centerLevel, onClose,
      e('div', { className: 'chat-tabs' }, [['military', 'Military'], ['civil', 'Economy & realm']].map(([id, name]) =>
        e('button', { key: id, className: 'chat-tab' + (branch === id ? ' active' : ''), onClick: () => setBranch(id) }, name))),
      e('div', { className: 'action-row' }, e('button', { className: 'action-btn secondary', onClick: onUpgradeCenter }, 'Upgrade the Center')),
      cur && e('p', { className: 'sheet-desc' }, 'Studying ' + research.techs.find((t) => t.id === cur.id).name + ' · ' + fmtTime((cur.endsAt - serverNow()) / 1000) + ' left'),
      research.techs.filter((t) => t.branch === branch).map((t) => {
        const n = t.next, poor = n && Object.entries(n.cost).some(([r, v]) => (resources[r] || 0) < v);
        return row(t.id, e(React.Fragment, null,
          e('b', null, t.name + '  ' + t.level + '/' + t.max),
          e('div', { style: { fontSize: 12, opacity: .8 } }, t.desc + ': +' + Math.round(t.level * t.per * 100) + '%' + (n ? ' → +' + Math.round((t.level + 1) * t.per * 100) + '%' : '')),
          n && e('div', { style: { fontSize: 11, opacity: .65 } }, Object.entries(n.cost).map(([r, v]) => fmt(v) + ' ' + r).join(' · ') + ' · ' + fmtTime(n.seconds))),
        !n ? e('b', null, 'MAX') : n.blocked === 'center_level' ? button('Center Lv ' + (t.level + 1), onUpgradeCenter)
          : button('Study', () => onStart(t.id), !!cur || poor));
      }));
  }

  function EmbassySheet({ embassy, troops, me, serverNow, onClose, onDonate, onUpgrade }) {
    useSecond();
    const [members, setMembers] = useState(null);
    const [to, setTo] = useState(null);
    const [room, setRoom] = useState(null);
    const [pick, setPick] = useState({});
    useEffect(() => { socialApi.getAlliance().then((r) => setMembers((r.alliance?.members || []).filter((m) => m.id !== me))).catch(() => setMembers([])); }, [me]);
    const choose = (id) => { setTo(id); setRoom(null); setPick({}); if (id) getRoom(id).then(setRoom).catch(() => {}); };
    const free = room ? Math.max(0, room.cap - room.used) : 0;
    const total = Object.values(pick).reduce((a, n) => a + n, 0);
    const list = (m) => Object.entries(m).filter(([, n]) => n > 0).map(([id, n]) => fmt(n) + '× ' + troopName(id)).join(', ');
    if (!embassy) return null;
    return sheet('Embassy', onClose,
      e('p', { className: 'sheet-desc' }, 'Troops from your allies stay here and defend your castle. ' + fmt(embassy.used) + ' / ' + fmt(embassy.cap) + ' places used.'),
      row('in', e('div', null, list(embassy.troops) || 'No allied troops yet',
        embassy.incoming.map((x, i) => e('div', { key: i, style: { fontSize: 12, opacity: .75 } }, x.from + ': ' + list(x.troops) + ' · arrives in ' + fmtTime((x.arriveAt - serverNow()) / 1000)))),
        button('Upgrade', onUpgrade)),
      e('h3', null, 'Donate troops'),
      members && !members.length && e('p', { className: 'sheet-desc' }, 'Join an alliance to donate troops.'),
      e('div', { className: 'chat-tabs', style: { flexWrap: 'wrap' } }, (members || []).map((m) =>
        e('button', { key: m.id, className: 'chat-tab' + (to === m.id ? ' active' : ''), onClick: () => choose(m.id) }, m.username))),
      to && room && e(React.Fragment, null,
        e('p', { className: 'sheet-desc' }, 'Room in their embassy: ' + fmt(free) + ' · selected: ' + fmt(total)),
        Object.entries(troops).filter(([, n]) => n > 0).map(([id, n]) => row(id, troopName(id) + ' (' + fmt(n) + ')',
          e('input', { type: 'number', min: 0, max: n, value: pick[id] || '', placeholder: '0', style: { width: 90 },
            onChange: (ev) => setPick({ ...pick, [id]: Math.max(0, Math.min(n, Math.floor(Number(ev.target.value) || 0))) }) }))),
        e('div', { className: 'action-row' }, button('Send as a gift', async () => { if (await onDonate(to, pick)) choose(to); }, !total || total > free))));
  }
  return { ResearchSheet, EmbassySheet };
}
