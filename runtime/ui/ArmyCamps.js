/** Army camps on the world map: send troops to a tapped point, see them there, call them home. */
import { getToken } from '../../src/api.js';

async function request(method, path, body) {
  const headers = { Authorization: `Bearer ${getToken()}` };
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(path, { method, headers, body: body && JSON.stringify(body), cache: 'no-store' });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.message || 'request failed');
  return data;
}
const sum = (m) => Object.values(m).reduce((a, n) => a + n, 0);

export function createArmyCamps({ React, Icon, troopName, fmtTime }) {
  const e = React.createElement;
  const { useState, useEffect, useRef } = React;

  return function ArmyCamps({ sceneRef }) {
    const [data, setData] = useState({ posts: [], troops: {}, max: 3 });
    const [open, setOpen] = useState(null); // { x, y } = new camp there, { id } = an existing one
    const [pick, setPick] = useState({});
    const [error, setError] = useState('');
    const [status, setStatus] = useState('loading'); // 'loading' | 'ok' | the reason it failed
    const [, tick] = useState(0);
    const skew = useRef(0), dataRef = useRef(data), marks = useRef(new Map());
    dataRef.current = data;
    const now = () => Date.now() + skew.current;
    const take = (r) => { skew.current = r.now - Date.now(); setData(r); };
    const load = () => request('GET', '/api/game/posts').then((r) => { take(r); setStatus('ok'); }).catch((err) => setStatus(err.message));
    const economyChanged = () => window.dispatchEvent(new CustomEvent('kingdoms:server', { detail: { type: 'alliance', why: 'donation' } }));

    useEffect(() => {
      load();
      const onHere = (ev) => { setPick({}); setError(''); setOpen(ev.detail); load(); };
      window.addEventListener('kingdoms:camp-here', onHere);

      const draw = () => {
        const scene = sceneRef.current;
        if (!scene?.map || !scene.add) return;
        const seen = new Set();
        for (const p of dataRef.current.posts) {
          const t = now();
          if (p.returnAt && t >= p.returnAt) continue;
          // share of the road from the castle to the camp
          let f = Math.min(1, (t - p.departAt) / Math.max(1, p.arriveAt - p.departAt));
          if (p.returnAt) f = (p.turnedAt ?? 1) * (1 - (t - p.recallAt) / (p.returnAt - p.recallAt));
          const a = scene.map.tileToWorld(p.from.tileX, p.from.tileY), b = scene.map.tileToWorld(p.to.tileX, p.to.tileY);
          const road = scene._roadBetweenWorld?.(a.x, a.y, b.x, b.y);
          const at = road ? scene._roadPoint(road, f) : { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
          let mark = marks.current.get(p.id);
          if (!mark?.scene) {
            mark = scene.add.text(0, 0, '', { fontSize: '26px', fontStyle: 'bold', color: '#fff', stroke: '#000', strokeThickness: 5, align: 'center' })
              .setOrigin(0.5, 0.8).setDepth(1e6).setInteractive({ useHandCursor: true });
            mark.on('pointerup', (ptr) => { if (ptr.getDistance() < 10) { setError(''); setOpen({ id: p.id }); } });
            marks.current.set(p.id, mark);
          }
          const camped = !p.returnAt && f >= 1;
          mark.setText((camped ? '⛺' : '⚔') + '\n' + sum(p.troops)).setPosition(at.x, at.y).setScale(1 / (scene.focus?.zoom || 1));
          seen.add(p.id);
        }
        for (const [id, mark] of marks.current) if (!seen.has(id)) { mark.destroy(); marks.current.delete(id); }
      };
      const fast = setInterval(draw, 100);
      const slow = setInterval(() => {
        tick((n) => n + 1);
        if (dataRef.current.posts.some((p) => p.returnAt && p.returnAt <= now())) load().then(economyChanged);
      }, 1000);
      return () => {
        clearInterval(fast); clearInterval(slow);
        window.removeEventListener('kingdoms:camp-here', onHere);
        for (const mark of marks.current.values()) mark.destroy();
        marks.current.clear();
      };
    }, []);

    if (!open) return null;
    const post = open.id && data.posts.find((p) => p.id === open.id);
    if (open.id && !post) return null;
    const act = (path, body) => request('POST', path, body).then((r) => { take(r); setOpen(null); economyChanged(); }).catch((err) => setError(err.message));
    const list = (m) => Object.entries(m).map(([id, n]) => n + '× ' + troopName(id)).join(', ');
    const total = sum(pick);

    return e('div', { className: 'overlay open', onClick: (ev) => { if (ev.target === ev.currentTarget) setOpen(null); } },
      e('div', { className: 'sheet', style: { maxHeight: '80vh', overflowY: 'auto' } },
        e('div', { className: 'sheet-head' }, e('div', { className: 'sheet-title' }, e('h2', null, 'Army camp')), e('button', { className: 'close-btn', onClick: () => setOpen(null) }, Icon('close'))),
        error && e('p', { className: 'sheet-desc', style: { color: '#ff8a7a' } }, error),
        post ? [
          e('p', { key: 'l', className: 'sheet-desc' }, list(post.troops)),
          e('p', { key: 's', className: 'sheet-desc' }, post.returnAt ? 'Coming home: ' + fmtTime((post.returnAt - now()) / 1000)
            : post.arriveAt > now() ? 'Marching: ' + fmtTime((post.arriveAt - now()) / 1000) : 'Camped at tile ' + Math.round(post.to.tileX) + ', ' + Math.round(post.to.tileY)),
          !post.returnAt && e('div', { key: 'b', className: 'action-row' }, e('button', { className: 'action-btn primary', onClick: () => act('/api/game/posts/recall', { id: post.id }) }, 'Recall')),
        ] : [
          e('p', { key: 'd', className: 'sheet-desc' }, 'Tile ' + Math.round(open.x) + ', ' + Math.round(open.y) + ' · camps ' + data.posts.length + '/' + data.max),
          status !== 'ok' ? e('p', { key: 'st', className: 'sheet-desc', style: { color: status === 'loading' ? undefined : '#ff8a7a' } },
            status === 'loading' ? 'Loading your troops…' : 'Could not load your troops: ' + status + '. Restart the game server and try again.')
            : !sum(data.troops) && e('p', { key: 'no', className: 'sheet-desc' }, 'No soldiers at home. Train troops in the barracks, or wait for your armies to come back.'),
          ...Object.entries(data.troops).filter(([, n]) => n > 0).map(([id, n]) => e('div', { key: id, className: 'prod-row' },
            e('span', { style: { flex: 1 } }, troopName(id) + ' (' + n + ')'),
            e('input', { type: 'number', min: 0, max: n, placeholder: '0', value: pick[id] || '', style: { width: 80 },
              onChange: (ev) => setPick({ ...pick, [id]: Math.max(0, Math.min(n, Math.floor(Number(ev.target.value) || 0))) }) }),
            e('button', { className: 'chat-tab', onClick: () => setPick({ ...pick, [id]: n }) }, 'Max'))),
          e('div', { key: 'go', className: 'action-row' }, e('button', { className: 'action-btn primary', disabled: !total, onClick: () => act('/api/game/posts/send', { x: open.x, y: open.y, troops: pick }) }, 'Camp here (' + total + ')')),
        ]));
  };
}
