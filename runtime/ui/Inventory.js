/** Inventory sheet: the item cards (public/assets/items/<id>.webp) and how to use each one. */
import { getToken, ApiError } from '../../src/api.js';

export async function request(method, path, body) {
  const headers = { Authorization: `Bearer ${getToken()}` };
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(path, { method, headers, body: body && JSON.stringify(body), cache: 'no-store' });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new ApiError(res.status, data?.message || 'request failed', data || {});
  return data;
}
export const useItemApi = (body) => request('POST', '/api/game/items/use', body);

const TABS = [['all', 'All', /./], ['res', 'Resources', /^(food|wood|stone|iron|coin)/], ['war', 'War', /^(shield|boots)/], ['tp', 'Teleport', /^tp_/]];
const ORDER = ['food', 'wood', 'stone', 'iron', 'coin', 'shield', 'boots', 'tp'];

export function createInventory({ React, Icon, fmtTime }) {
  const e = React.createElement;
  return function InventorySheet({ items, shieldUntil, expeds, serverNow, onUse, onClose }) {
    const [tab, setTab] = React.useState('all');
    const [sel, setSel] = React.useState(null);
    const [provinces, setProvinces] = React.useState([]);
    const [xy, setXy] = React.useState('');
    React.useEffect(() => { if (sel === 'tp_province') request('GET', '/api/game/items/provinces').then((r) => setProvinces(r.provinces)).catch(() => {}); }, [sel]);
    const re = TABS.find((t) => t[0] === tab)[2];
    const ids = Object.keys(items).filter((id) => items[id] > 0 && re.test(id))
      .sort((a, b) => ORDER.indexOf(a.split('_')[0]) - ORDER.indexOf(b.split('_')[0]) || (a < b ? -1 : 1));
    const picked = sel && items[sel] > 0 ? sel : null;
    const kind = picked && picked.split('_')[0];
    const btn = (label, body, key) => e('button', { key: key || label, className: 'action-btn primary', onClick: () => onUse({ id: picked, ...body }) }, label);

    let actions = null;
    if (kind === 'boots') {
      const marches = expeds.filter((m) => (m.status === 'marching' ? m.arriveAt : m.returnAt) > serverNow());
      actions = marches.length ? marches.map((m, i) => btn('Army ' + (i + 1) + ' · ' + (m.status === 'marching' ? 'going' : 'returning'), { expeditionId: m.id }, m.id))
        : e('p', { className: 'sheet-desc' }, 'No army is on the road.');
    } else if (picked === 'tp_province') {
      actions = provinces.length ? provinces.map((p) => btn(p.name, { provinceId: p.id }, p.id))
        : e('p', { className: 'sheet-desc' }, 'Your alliance does not hold a province yet.');
    } else if (picked === 'tp_world') {
      const [x, y] = xy.split(/[,\s]+/).filter(Boolean).map(Number);
      actions = [e('input', { key: 'i', value: xy, placeholder: 'X, Y (optional)', onChange: (ev) => setXy(ev.target.value), style: { minWidth: 0, flex: 1 } }),
        btn(Number.isFinite(y) ? 'Teleport there' : 'Random place', Number.isFinite(y) ? { x, y } : {}, 'go')];
    } else if (kind === 'shield') actions = btn('Activate', {});
    else if (picked) actions = [btn('Use 1', { count: 1 }), items[picked] > 1 && btn('Use all (' + items[picked] + ')', { count: items[picked] })];

    const left = (shieldUntil - serverNow()) / 1000;
    return e('div', { className: 'overlay open', onClick: (ev) => { if (ev.target === ev.currentTarget) onClose(); } },
      e('div', { className: 'sheet', style: { maxHeight: '82vh', overflowY: 'auto' } },
        e('div', { className: 'sheet-head' }, e('div', { className: 'sheet-title' }, e('div', { className: 'icon-wrap' }, window.__artIcon ? window.__artIcon('bag', 'chest') : Icon('chest')), e('h2', null, 'Inventory')), e('button', { className: 'close-btn', onClick: onClose }, Icon('close'))),
        left > 0 && e('p', { className: 'sheet-desc' }, 'Shield active: ' + fmtTime(left)),
        e('div', { className: 'chat-tabs' }, TABS.map(([id, name]) => e('button', { key: id, className: 'chat-tab' + (tab === id ? ' active' : ''), onClick: () => setTab(id) }, name))),
        !ids.length && e('p', { className: 'sheet-desc' }, 'Nothing here yet. Beat camps, win events and hunt the elephant to get items.'),
        e('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))', gap: 8, margin: '10px 0' } }, ids.map((id) =>
          e('button', { key: id, onClick: () => setSel(id), style: { position: 'relative', padding: 0, background: 'none', cursor: 'pointer', borderRadius: 12, border: '2px solid ' + (picked === id ? '#ffd34d' : 'transparent') } },
            e('img', { src: '/assets/items/' + id + '.webp', alt: id, draggable: false, style: { width: '100%', display: 'block' } }),
            e('b', { style: { position: 'absolute', top: 6, right: 8, color: '#fff', textShadow: '0 1px 3px #000' } }, '×' + items[id])))),
        picked && e('div', { className: 'action-row', style: { flexWrap: 'wrap' } }, actions)));
  };
}
