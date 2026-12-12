import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errText } from '../api.js';
import { useApp } from '../ctx.jsx';
import { can, useAsync, useDebounced } from '../lib.js';
import { Avatar, Empty, ErrorBox, Icon, OnlineDot, PageHeader, Pagination, Pill, Section, Spinner } from '../ui.jsx';

// Gallery of every photo players uploaded (the game's ready-made emblems are not listed).
export default function Avatars() {
  const { admin, toast } = useApp();
  const canEdit = can(admin.role, 'moderator');
  const [f, setF] = useState({ q: '', blocked: false, page: 1 });
  const [busyId, setBusyId] = useState(null);
  const q = useDebounced(f.q);
  const qs = new URLSearchParams({ q, blocked: f.blocked ? '1' : '', page: f.page, pageSize: 24 });
  const { data, error, loading, reload } = useAsync(() => api(`/avatars?${qs}`), [q, f.blocked, f.page]);
  const set = (patch) => setF((o) => ({ ...o, page: 1, ...patch }));

  const remove = async (p, block) => {
    const msg = block ? `عکس ${p.username} حذف شود و تغییر عکس برایش مسدود شود؟` : `عکس ${p.username} حذف شود؟`;
    if (!confirm(msg)) return;
    setBusyId(p.id);
    try { await api(`/players/${p.id}/avatar${block ? '?block=1' : ''}`, { method: 'DELETE' }); toast('عکس حذف شد.'); reload(true); }
    catch (e) { toast(errText(e), 'err'); }
    finally { setBusyId(null); }
  };

  return (
    <>
      <PageHeader title="عکس‌های پروفایل" sub="همه‌ی عکس‌هایی که بازیکن‌ها آپلود کرده‌اند؛ نامناسب‌ها را اینجا حذف کن" />
      <Section>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <div className="relative min-w-[220px] flex-1">
            <Icon n="search" size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-faint" />
            <input className="input ps-9 ltr" placeholder="نام کاربری" value={f.q} onChange={(e) => set({ q: e.target.value })} aria-label="جستجو" />
          </div>
          <label className="flex items-center gap-2 text-sm text-mute"><input type="checkbox" checked={f.blocked} onChange={(e) => set({ blocked: e.target.checked })} />فقط تغییر-عکس-مسدودها</label>
        </div>
        {loading && !data ? <Spinner /> : error ? <div className="p-4"><ErrorBox error={error} retry={reload} /></div> : !data.items.length ? <Empty>عکس آپلودشده‌ای پیدا نشد.</Empty> : (
          <ul className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {data.items.map((p) => (
              <li key={p.id} className="flex flex-col overflow-hidden rounded-xl border border-line bg-raised/40">
                <Link to={`/players/${p.id}`} className="block aspect-square bg-ink" aria-label={`پروفایل ${p.username}`}>
                  <img alt="" src={p.avatar} loading="lazy" className="h-full w-full object-cover" />
                </Link>
                <div className="flex flex-1 flex-col gap-2 p-2.5">
                  <Link to={`/players/${p.id}`} className="flex items-center gap-2 text-sm font-medium"><OnlineDot on={p.online} /><span className="ltr truncate">{p.username}</span></Link>
                  {p.avatarBlocked && <Pill tone="signal">تغییر عکس مسدود</Pill>}
                  {canEdit && (
                    <div className="mt-auto flex flex-col gap-1.5">
                      <button className="btn-danger btn-sm w-full" disabled={busyId === p.id} onClick={() => remove(p, false)}><Icon n="trash" size={14} />حذف</button>
                      {!p.avatarBlocked && <button className="btn-ghost btn-sm w-full" disabled={busyId === p.id} onClick={() => remove(p, true)}>حذف و مسدود</button>}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(page) => setF((o) => ({ ...o, page }))} />}
      </Section>
    </>
  );
}
