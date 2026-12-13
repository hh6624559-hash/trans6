import { h, mount } from '../dom.js';
import { t } from '../i18n.js';
import { get, post } from '../api.js';
import { action, toast, empty, confirmBox } from '../ui.js';

/** Danh sách ngân hàng câu hỏi: lọc, phân trang, tích chọn nhiều câu (cả trang hoặc TẤT CẢ câu khớp bộ lọc) rồi xoá một lần. */
export function bankSection(rowFn) {
  const f = { status: '', source: '', cefr: '', type: '' }; let offset = 0, limit = 50, data = { total: 0, questions: [] };
  const picked = new Set(); let allMatching = false;
  const wrap = h('section', { class: 'card stack' });
  const sel = (key, opts, label) => h('label', { class: 'small' }, label, ' ', h('select', { 'aria-label': label, onchange: (e) => { f[key] = e.target.value; offset = 0; picked.clear(); allMatching = false; load(); } },
    opts.map(([v, l]) => h('option', { value: v, selected: f[key] === v }, l))));
  const qs = () => { const p = new URLSearchParams({ limit: String(limit), offset: String(offset) }); for (const [k, v] of Object.entries(f)) if (v) p.set(k, v); return p.toString(); };
  const filterBody = () => Object.fromEntries(Object.entries(f).filter(([, v]) => v));
  async function load() { data = await get(`/teacher/questions?${qs()}`); draw(); }
  const selectedCount = () => (allMatching ? data.total : picked.size);
  function draw() {
    const pageIds = data.questions.map((q) => q.id), allOnPage = pageIds.length > 0 && pageIds.every((id) => picked.has(id) || allMatching);
    const master = h('input', { type: 'checkbox', 'aria-label': t('qb.selectPage'), checked: allOnPage, onchange: (e) => { allMatching = false; for (const id of pageIds) (e.target.checked ? picked.add(id) : picked.delete(id)); draw(); } });
    const del = h('button', { class: 'btn danger small', type: 'button', disabled: !selectedCount(), onclick: action(async () => {
      const n = selectedCount();
      if (!n || !(await confirmBox(t('qb.confirm', { n }), { danger: true }))) return;
      const r = await post('/teacher/questions/bulk-delete', allMatching ? { filter: filterBody() } : { ids: [...picked] });
      toast(t('qb.done', { d: r.deleted, r: r.retired })); picked.clear(); allMatching = false; await load();
    }) }, '🗑 ', t('qb.deleteSel', { n: selectedCount() }));
    const rows = data.questions.map((q) => {
      const tr = rowFn(q), cb = h('input', { type: 'checkbox', 'aria-label': t('qb.selectOne'), checked: allMatching || picked.has(q.id), onchange: (e) => { allMatching = false; e.target.checked ? picked.add(q.id) : picked.delete(q.id); draw(); } });
      tr.prepend(h('td', {}, cb)); return tr;
    });
    const pages = Math.max(1, Math.ceil(data.total / limit)), page = Math.floor(offset / limit) + 1;
    mount(wrap,
      h('div', { class: 'row' },
        sel('status', [['', t('qb.allStatus')], ['draft', t('q.status.draft')], ['in_review', t('q.status.in_review')], ['approved', t('q.status.approved')], ['published', t('q.status.published')], ['retired', t('q.status.retired')]], t('col.state')),
        sel('source', [['', t('qb.allSource')], ['ai', 'AI'], ['teacher', t('qb.teacherSrc')]], t('qb.source')),
        sel('cefr', [['', t('qb.allLevel')], ...['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((x) => [x, x])], t('qai.level')),
        sel('type', [['', t('qb.allType')], ...['mcq_single', 'fill_blank', 'matching'].map((x) => [x, t('q.type.' + x)])], t('q.type'))),
      h('div', { class: 'row between' }, h('label', { class: 'check' }, master, h('span', {}, t('qb.selectPage'))), h('span', { class: 'muted' }, t('qb.total', { n: data.total })), del),
      allOnPage && !allMatching && data.total > pageIds.length ? h('p', { class: 'banner' }, t('qb.pageSelected', { n: pageIds.length }), ' ', h('button', { class: 'btn ghost small', type: 'button', onclick: () => { allMatching = true; draw(); } }, t('qb.selectAllMatching', { n: data.total }))) : null,
      allMatching ? h('p', { class: 'banner' }, t('qb.allMatchingSelected', { n: data.total }), ' ', h('button', { class: 'btn ghost small', type: 'button', onclick: () => { allMatching = false; picked.clear(); draw(); } }, t('qb.clear'))) : null,
      data.questions.length ? h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['', 'q.stem', 'q.type', 'col.state', ''].map((k) => h('th', {}, k && t(k))))), h('tbody', {}, rows))) : empty(t('q.none')),
      pages > 1 ? h('div', { class: 'row between' }, h('button', { class: 'btn ghost small', type: 'button', disabled: offset === 0, onclick: () => { offset = Math.max(0, offset - limit); load(); } }, '←'), h('span', { class: 'muted small' }, `${page}/${pages}`), h('button', { class: 'btn ghost small', type: 'button', disabled: page >= pages, onclick: () => { offset += limit; load(); } }, '→')) : null);
  }
  load().catch(() => mount(wrap, empty(t('q.none'))));
  return wrap;
}
