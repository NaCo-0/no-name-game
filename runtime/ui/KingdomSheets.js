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
    const [branch, setBranch] = useState('economy');
    const [picked, setPicked] = useState(null);
    if (!research) return null;
    const cur = research.current;
    return sheet('Research Center · Lv ' + research.centerLevel, onClose,
      e('div', { className: 'chat-tabs' }, [['economy', 'Economy'], ['military', 'Military']].map(([id, name]) =>
        e('button', { key: id, className: 'chat-tab' + (branch === id ? ' active' : ''), onClick: () => setBranch(id) }, name))),
      e('div', { className: 'action-row' }, e('button', { className: 'action-btn secondary', onClick: onUpgradeCenter }, 'Upgrade the Center')),
      cur && e('p', { className: 'sheet-desc' }, 'Studying ' + research.techs.find((t) => t.id === cur.id).name + ' · ' + fmtTime((cur.endsAt - serverNow()) / 1000) + ' left'),
      tree(),
      detail());

    // ---- the tree: one row per tier, lines from each prerequisite ----
    function tree() {
      const list = research.techs.filter((t) => t.branch === branch);
      if (list.some((t) => t.tier === undefined)) return e('p', { className: 'sheet-desc' }, 'Restart the game server to load the research tree.');
      const byId = Object.fromEntries(list.map((t) => [t.id, t]));
      // Columns are laid out per row so boxes never overlap: 3 per row -> thirds, 2 -> halves, 1 -> centered.
      const rowCount = {};
      list.forEach((t) => { rowCount[t.tier] = (rowCount[t.tier] || 0) + 1; });
      const slot = (t) => {
        const n = rowCount[t.tier];
        if (n >= 3) return { cx: t.col < 0.35 ? 100 / 6 : t.col > 0.65 ? 500 / 6 : 50, w: 100 / 3 - 2 };
        if (n === 2) return { cx: t.col < 0.5 ? 25 : 75, w: 46 };
        return { cx: 50, w: 46 };
      };
      const ROW = 104, BOX = 78, height = (Math.max(...list.map((t) => t.tier)) + 1) * ROW - (ROW - BOX);
      const lines = list.flatMap((t) => t.requires.map((r) => {
        const from = byId[r.id], x1 = slot(from).cx, y1 = from.tier * ROW + BOX, x2 = slot(t).cx, y2 = t.tier * ROW, mid = y2 - (ROW - BOX) / 2;
        return e('path', { key: r.id + t.id, d: `M${x1} ${y1} V${mid} H${x2} V${y2}`, fill: 'none', strokeWidth: r.met ? 3 : 2,
          stroke: r.met ? '#e7b94a' : '#6b625a', strokeDasharray: r.met ? undefined : '5 4', vectorEffect: 'non-scaling-stroke' });
      }));
      return e('div', { style: { position: 'relative', height, margin: '10px 0', flex: '0 0 auto' } },
        e('svg', { viewBox: `0 0 100 ${height}`, preserveAspectRatio: 'none', style: { position: 'absolute', inset: 0, width: '100%', height } }, lines),
        list.map((t) => {
          const { cx, w } = slot(t), blocked = t.locked || (t.next && t.next.blocked === 'center_level');
          return e('button', {
            key: t.id, onClick: () => setPicked(t.id),
            style: {
              position: 'absolute', top: t.tier * ROW, left: `${cx - w / 2}%`, width: `${w}%`, height: BOX, borderRadius: 12, cursor: 'pointer', padding: '6px 6px', boxSizing: 'border-box', overflow: 'hidden',
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 3, lineHeight: 1.15,
              color: '#f4efe0', background: t.level ? '#3b2f1c' : '#24201c', opacity: blocked ? 0.6 : 1,
              border: (blocked && !t.level && picked !== t.id ? '2px dashed ' : '2px solid ') + (picked === t.id ? '#fff' : cur && cur.id === t.id ? '#6fd37a' : t.level ? '#e7b94a' : '#6b625a'),
            },
          },
            e('b', { style: { fontSize: 11.5, wordBreak: 'break-word' } }, t.name),
            e('span', { style: { fontSize: 12, fontWeight: 600 } }, cur && cur.id === t.id ? fmtTime((cur.endsAt - serverNow()) / 1000) : t.level + ' / ' + t.max),
            e('span', { style: { fontSize: 9.5, opacity: .6 } }, 'Lv ' + t.centerNeeded));
        }));
    }

    function detail() {
      const t = research.techs.find((x) => x.id === picked && x.branch === branch);
      if (!t) return e('p', { className: 'sheet-desc' }, 'Tap a research to see it.');
      const n = t.next, poor = n && Object.entries(n.cost).some(([r, v]) => (resources[r] || 0) < v);
      const pct = (level) => '+' + Math.round(level * t.per * 100) + '%';
      return e('div', { style: { position: 'sticky', bottom: 0, background: '#1b1612', border: '1px solid #5a4c38', borderRadius: 12, padding: 10, flex: '0 0 auto' } },
        e('b', null, t.name + ' · Lv ' + t.level + '/' + t.max),
        e('div', { style: { fontSize: 13, opacity: .85 } }, t.desc + ': ' + pct(t.level) + (n ? ' → ' + pct(t.level + 1) : '')),
        e('div', { style: { fontSize: 12, color: research.centerLevel >= t.centerNeeded ? '#6fd37a' : '#ff8a7a' } }, (research.centerLevel >= t.centerNeeded ? '✓ ' : '✗ ') + 'Research Center Lv ' + t.centerNeeded),
        (t.requires || []).map((r) => e('div', { key: r.id, style: { fontSize: 12, color: r.met || !t.locked ? '#6fd37a' : '#ff8a7a' } }, (r.met || !t.locked ? '✓ ' : '✗ ') + 'Needs ' + r.name + ' Lv ' + r.level)),
        n && e('div', { style: { fontSize: 12, opacity: .7 } }, Object.entries(n.cost).map(([r, v]) => fmt(v) + ' ' + r).join(' · ') + ' · ' + fmtTime(n.seconds)),
        e('div', { className: 'action-row' }, !n ? e('b', null, 'MAX')
          : n.blocked === 'center_level' ? button('Upgrade Center to Lv ' + t.centerNeeded, onUpgradeCenter)
            : button(t.locked ? 'Locked' : cur ? 'Busy' : poor ? 'Not enough resources' : 'Study', () => onStart(t.id), t.locked || !!cur || poor)));
    }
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
