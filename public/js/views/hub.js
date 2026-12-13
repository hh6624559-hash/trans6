import { h, mount, fmtDate } from '../dom.js';
import { t, getLocale } from '../i18n.js';
import { get, post, del } from '../api.js';
import { action, toast, field, empty, confirmBox, bar } from '../ui.js';
import { nav } from '../app.js';

const dt = (iso) => (iso ? fmtDate(iso, getLocale()) : '—');
const badge = (n) => (n ? h('span', { class: 'badge warn', 'aria-label': t('hub.unread', { n }) }, n) : null);

// ---------- thành phần dùng chung ----------
function announcementList(list, { onDelete } = {}) {
  if (!list.length) return empty(t('hub.noAnnouncements'));
  return h('div', { class: 'stack' }, list.map((a) => h('article', { class: 'card' },
    h('div', { class: 'row between' }, h('b', {}, a.pinned ? '📌 ' : '', a.title), h('span', { class: 'muted small' }, dt(a.createdAt), a.author ? ` · ${a.author}` : '')),
    h('p', { style: 'white-space:pre-wrap' }, a.body),
    onDelete && h('button', { class: 'btn ghost small', onclick: action(async () => { if (await confirmBox(t('hub.deleteAnn'), { danger: true })) await onDelete(a); }) }, t('common.delete')))));
}

function threadView({ load, send, canSend = true, mineRole, title, back }) {
  const box = h('div', { class: 'stack', 'aria-live': 'polite' }), txt = h('textarea', { id: 'th-t', rows: 3, maxlength: 1000, placeholder: t('hub.msgPh'), required: true });
  const draw = async () => {
    const r = await load();
    mount(box, r.messages.length ? r.messages.map((m) => h('div', { class: ['card', m.role === mineRole ? 'msg-mine' : 'msg-other'] },
      h('div', { class: 'muted small' }, m.senderName, ' · ', dt(m.createdAt)), h('p', { style: 'white-space:pre-wrap;margin:.25rem 0 0' }, m.body))) : empty(t('hub.noMessages')));
    return r;
  };
  const form = h('form', { class: 'card stack', onsubmit: action(async (ev) => { ev.preventDefault(); await send(txt.value); txt.value = ''; await draw(); }) },
    field('th-t', t('hub.write'), txt), h('p', { class: 'muted small' }, t('hub.adultsOnly')), h('p', {}, h('button', { class: 'btn', type: 'submit' }, t('hub.send'))));
  const wrap = h('div', {}, h('p', {}, h('a', { href: back }, '← ', t('common.back'))), h('h1', {}, title), box, form);
  draw().then((r) => { if (r.canSend === false) { form.hidden = true; wrap.append(h('p', { class: 'banner' }, t('error.MESSAGING_OFF'))); } }).catch(() => {});
  const poll = setInterval(() => { if (!document.body.contains(box)) return clearInterval(poll); if (document.activeElement !== txt) draw().catch(() => {}); }, 15000);
  return wrap;
}

// ---------- học viên: Lớp của tôi ----------
export async function myClasses() {
  const { classes } = await get('/me/classes');
  return h('div', {}, h('h1', {}, t('hub.myClasses')), h('p', { class: 'muted' }, t('hub.myClassesHint')),
    classes.length ? h('div', { class: 'grid c2' }, classes.map((c) => h('a', { class: 'card', href: `#/classes/${c.id}` },
      h('h3', {}, c.name), h('div', { class: 'muted small' }, t('hub.teacher'), ': ', c.teacher),
      h('div', { class: 'row' }, h('span', { class: 'badge' }, t('hub.nAssign', { n: c.assignments })), h('span', { class: 'badge' }, t('hub.nAnn', { n: c.announcements })), c.nextSession && h('span', { class: 'badge brand' }, '📅 ', dt(c.nextSession)))))) : empty(t('hub.noClasses')),
    h('p', { class: 'muted small' }, t('hub.personalSeparate'), ' ', h('a', { href: '#/' }, t('nav.home'))));
}

export async function myClass({ params }) {
  const c = await get(`/me/classes/${params.id}`);
  const pct = (a) => (a.words ? Math.round((a.started / a.words) * 100) : 0);
  return h('div', {}, h('p', {}, h('a', { href: '#/classes' }, '← ', t('hub.myClasses'))), h('h1', {}, c.name), h('p', { class: 'muted' }, t('hub.teacher'), ': ', c.teacher),
    h('section', { class: 'card' }, h('h2', {}, t('hub.announcements')), announcementList(c.announcements)),
    h('section', { class: 'card' }, h('h2', {}, t('hub.assignments')), c.assignments.length ? c.assignments.map((a) => h('div', { class: 'stack' },
      h('div', { class: 'row between' }, h('a', { href: `#/collections/${a.collectionId}` }, a.title), h('span', { class: 'muted small' }, a.dueAt ? t('hub.due', { d: dt(a.dueAt) }) : t('teacher.noDue'))), bar(pct(a), 100))) : empty(t('teacher.noAssignments'))),
    h('section', { class: 'card' }, h('h2', {}, t('hub.exams')), c.exams.length ? c.exams.map((x) => h('div', { class: 'row between' },
      h('a', { href: '#/assignments' }, x.title), h('span', { class: 'muted small' }, x.bestPct != null ? t('hub.bestScore', { n: x.bestPct }) : t('hub.notDone'), ` · ${x.attempts}/${x.maxAttempts}`))) : empty(t('hub.noExams'))),
    h('section', { class: 'card' }, h('h2', {}, t('teacher.sessions')), c.sessions.length ? c.sessions.map((s) => h('div', { class: 'row between' }, h('b', {}, s.title), h('span', { class: 'muted small' }, dt(s.startsAt), s.roomUrl ? ' · ' : '', s.roomUrl && h('a', { href: s.roomUrl, target: '_blank', rel: 'noopener noreferrer' }, t('hub.joinSession'))))) : empty(t('teacher.noSessions'))));
}

// ---------- giám hộ: bài/điểm + hộp thư ----------
export async function classwork({ params }) {
  const { classes } = await get(`/guardian/children/${params.id}/classwork`);
  return h('div', {}, h('p', {}, h('a', { href: `#/g/child/${params.id}` }, '← ', t('guardian.title'))), h('h1', {}, t('hub.classwork')),
    classes.length ? classes.map((c) => h('section', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, c.name), h('a', { class: 'btn ghost small', href: `#/g/child/${params.id}/inbox/${c.id}` }, '✉ ', t('hub.messageTeacher'))),
      h('p', { class: 'muted small' }, t('hub.teacher'), ': ', c.teacher),
      c.announcements.length > 0 && h('div', {}, h('h3', {}, t('hub.announcements')), announcementList(c.announcements)),
      h('h3', {}, t('hub.assignments')), c.assignments.length ? c.assignments.map((a) => h('div', { class: 'row between' }, h('span', {}, a.title, ' · ', t('hub.progress', { a: a.started, b: a.words })), h('span', { class: 'muted small' }, a.dueAt ? t('hub.due', { d: dt(a.dueAt) }) : t('teacher.noDue')))) : empty(t('teacher.noAssignments')),
      h('h3', {}, t('hub.exams')), c.exams.length ? c.exams.map((x) => h('div', { class: 'row between' }, h('span', {}, x.title), h('b', {}, x.bestPct != null ? `${x.bestPct}%` : t('hub.notDone')))) : empty(t('hub.noExams')))) : empty(t('hub.noClasses')));
}

export async function inbox({ params }) {
  const r = await get(`/guardian/children/${params.id}/threads`);
  return h('div', {}, h('p', {}, h('a', { href: `#/g/child/${params.id}` }, '← ', t('guardian.title'))), h('h1', {}, t('hub.inbox')), h('p', { class: 'muted' }, t('hub.adultsOnly')),
    r.threads.length ? h('div', { class: 'stack' }, r.threads.map((x) => h('a', { class: 'card', href: `#/g/child/${params.id}/inbox/${x.classId}` },
      h('div', { class: 'row between' }, h('b', {}, x.className, ' · ', x.teacher), badge(x.unread)), h('div', { class: 'muted small' }, x.last || t('hub.noMessages'))))) : empty(t('hub.noClasses')));
}

export async function guardianThread({ params }) {
  const { id, cid } = params, base = `/guardian/children/${id}/classes/${cid}/messages`;
  const first = await get(base);
  return threadView({ mineRole: 'guardian', title: first.teacher, back: `#/g/child/${id}/inbox`, load: () => get(base), send: (body) => post(base, { body }) });
}

// ---------- giáo viên: bảng điều khiển ----------
export async function dashboard() {
  const o = await get('/teacher/overview');
  const name = h('input', { id: 'tc-n', required: true, maxlength: 80 });
  const picked = new Set(), title = h('input', { id: 'an-t', maxlength: 80, required: true }), body = h('textarea', { id: 'an-b', rows: 3, maxlength: 2000, required: true });
  const annForm = h('form', { class: 'card stack', onsubmit: action(async (ev) => {
    ev.preventDefault(); if (!picked.size) { toast(t('hub.pickClass'), 'bad'); return; }
    const r = await post('/teacher/announcements', { classIds: [...picked], title: title.value, body: body.value });
    toast(t('hub.sentTo', { n: r.sent.length })); title.value = ''; body.value = '';
  }) }, h('h2', {}, t('hub.quickAnnounce')),
  h('div', { class: 'row' }, o.classes.map((c) => h('label', { class: 'check' }, h('input', { type: 'checkbox', onchange: (e) => (e.target.checked ? picked.add(c.id) : picked.delete(c.id)) }), h('span', {}, c.name)))),
  field('an-t', t('hub.annTitle'), title), field('an-b', t('hub.annBody'), body), h('p', {}, h('button', { class: 'btn', type: 'submit' }, t('hub.send'))));
  return h('div', {}, h('h1', {}, t('teacher.classes')),
    h('div', { class: 'grid c3' }, [[o.totals.classes, t('hub.statClasses')], [o.totals.students, t('hub.statStudents')], [o.needsGrading, t('hub.statGrading')], [o.unreadFamily, t('hub.statUnread')]].map(([n, l]) => h('div', { class: 'card' }, h('div', { class: 'stat' }, n), h('div', {}, l)))),
    o.classes.length ? h('div', { class: 'grid c2' }, o.classes.map((c) => h('a', { class: 'card', href: `#/t/class/${c.id}` }, h('h3', {}, c.name, ' ', badge(c.unreadFamily)),
      h('div', { class: 'muted small' }, t('teacher.students', { n: c.students }), ' · ', t('teacher.joinCode'), ': ', c.joinCode),
      h('div', { class: 'row' }, h('span', { class: 'badge' }, t('hub.nAssign', { n: c.assignments })), h('span', { class: 'badge' }, t('hub.nExam', { n: c.exams })), c.upcomingSessions ? h('span', { class: 'badge brand' }, '📅 ', c.upcomingSessions) : null)))) : empty(t('teacher.noStudents')),
    (o.care.length > 0 || o.dueSoon.length > 0 || o.upcoming.length > 0) && h('div', { class: 'grid c2' },
      o.care.length > 0 && h('section', { class: 'card' }, h('h2', {}, t('hub.needCare')), h('ul', {}, o.care.map((x) => h('li', {}, h('a', { href: `#/t/class/${x.classId}` }, x.name), ' · ', x.className, ' · ', x.lastActive ? t('hint.inactive_days', { days: Math.floor((Date.now() - Date.parse(x.lastActive)) / 86400e3) }) : t('hint.not_started'))))),
      o.dueSoon.length > 0 && h('section', { class: 'card' }, h('h2', {}, t('hub.dueSoon')), h('ul', {}, o.dueSoon.map((x) => h('li', {}, x.title, ' · ', x.className, ' · ', dt(x.dueAt))))),
      o.upcoming.length > 0 && h('section', { class: 'card' }, h('h2', {}, t('hub.upcoming')), h('ul', {}, o.upcoming.map((x) => h('li', {}, x.title, ' · ', x.className, ' · ', dt(x.startsAt)))))),
    o.classes.length > 0 && annForm,
    h('form', { class: 'card', onsubmit: action(async (ev) => { ev.preventDefault(); const c = await post('/teacher/classes', { name: name.value }); nav(`/t/class/${c.id}`); }) }, h('h2', {}, t('teacher.newClass')), field('tc-n', t('teacher.className'), name), h('p', {}, h('button', { class: 'btn', type: 'submit' }, t('common.create')))));
}

// ---------- giáo viên: trong trang lớp ----------
export async function classTools(classId, learners, afterChange) {
  const [{ announcements }, { assignments }, { classes }] = await Promise.all([get(`/teacher/classes/${classId}/announcements`), get(`/teacher/classes/${classId}/assignments`), get('/teacher/classes')]);
  const title = h('input', { id: 'ca-t', maxlength: 80, required: true }), body = h('textarea', { id: 'ca-b', rows: 3, maxlength: 2000, required: true }), pin = h('input', { id: 'ca-p', type: 'checkbox' });
  const listBox = h('div', {});
  const draw = (list) => mount(listBox, announcementList(list, { onDelete: async (a) => { await del(`/teacher/classes/${classId}/announcements/${a.id}`); draw(list.filter((x) => x.id !== a.id)); } }));
  draw(announcements);
  const others = classes.filter((c) => c.id !== classId);
  const creds = h('div', {});
  const cloneSel = h('select', { id: 'ca-cl', multiple: true, size: Math.min(5, Math.max(2, others.length)), 'aria-label': t('hub.cloneTo') }, others.map((c) => h('option', { value: c.id }, c.name)));
  const asgSel = h('select', { id: 'ca-as', 'aria-label': t('hub.pickAssignment') }, assignments.map((a) => h('option', { value: a.id }, a.title)));
  return h('div', { class: 'stack' },
    h('section', { class: 'card stack' }, h('h2', {}, t('hub.quickActions')), h('div', { class: 'row' },
      h('a', { class: 'btn', href: `#/t/class/${classId}/families` }, '✉ ', t('hub.familyInbox')),
      h('button', { class: 'btn ghost', onclick: action(async () => {
        if (!learners.length || !(await confirmBox(t('hub.resetAllConfirm', { n: learners.length }), { danger: true }))) return;
        const r = await post(`/teacher/classes/${classId}/reset-pins`, {});
        mount(creds, h('div', { class: 'banner', role: 'alert' }, h('p', {}, h('b', {}, t('teacher.pinsOnce'))), h('p', {}, t('auth.classCode'), ': ', h('b', {}, r.classCode)),
          h('table', {}, h('tbody', {}, r.credentials.map((x) => h('tr', {}, h('td', {}, x.displayName), h('td', {}, x.username), h('td', {}, h('code', {}, x.pin)))))), h('button', { class: 'btn small', onclick: () => window.print() }, t('hub.print'))));
      }) }, t('hub.resetAll'))), creds),
    h('form', { class: 'card stack', onsubmit: action(async (ev) => {
      ev.preventDefault(); const r = await post(`/teacher/classes/${classId}/announcements`, { title: title.value, body: body.value, pinned: pin.checked });
      toast(t('hub.sentTo', { n: r.recipients })); title.value = ''; body.value = ''; const f = await get(`/teacher/classes/${classId}/announcements`); draw(f.announcements); if (afterChange) afterChange();
    }) }, h('h2', {}, t('hub.announcements')), field('ca-t', t('hub.annTitle'), title), field('ca-b', t('hub.annBody'), body),
    h('label', { class: 'check', for: 'ca-p' }, pin, h('span', {}, t('hub.pin'))), h('p', {}, h('button', { class: 'btn', type: 'submit' }, t('hub.send'))), listBox),
    assignments.length && others.length ? h('form', { class: 'card stack', onsubmit: action(async (ev) => {
      ev.preventDefault(); const ids = [...cloneSel.selectedOptions].map((o) => o.value); if (!ids.length) { toast(t('hub.pickClass'), 'bad'); return; }
      const r = await post(`/teacher/assignments/${asgSel.value}/clone`, { classIds: ids }); toast(t('hub.cloned', { n: r.cloned.length }));
    }) }, h('h2', {}, t('hub.cloneTitle')), field('ca-as', t('hub.pickAssignment'), asgSel), field('ca-cl', t('hub.cloneTo'), cloneSel, t('hub.multiHint')), h('p', {}, h('button', { class: 'btn', type: 'submit' }, t('hub.clone')))) : null);
}

export async function families({ params }) {
  const id = params.id, { families } = await get(`/teacher/classes/${id}/families`);
  const body = h('textarea', { id: 'bc-b', rows: 3, maxlength: 1000, required: true });
  return h('div', {}, h('p', {}, h('a', { href: `#/t/class/${id}` }, '← ', t('common.back'))), h('h1', {}, t('hub.familyInbox')), h('p', { class: 'muted' }, t('hub.adultsOnly')),
    h('form', { class: 'card stack', onsubmit: action(async (ev) => { ev.preventDefault(); const r = await post(`/teacher/classes/${id}/families/broadcast`, { body: body.value }); toast(t('hub.broadcastDone', { n: r.threads, s: r.skipped })); body.value = ''; nav(`/t/class/${id}/families`, true); }) },
      h('h2', {}, t('hub.broadcast')), field('bc-b', t('hub.write'), body), h('p', {}, h('button', { class: 'btn', type: 'submit' }, t('hub.sendAll')))),
    families.length ? h('div', { class: 'stack' }, families.map((f) => h('a', { class: 'card', href: `#/t/class/${id}/family/${f.id}` },
      h('div', { class: 'row between' }, h('b', {}, f.name), h('span', {}, badge(f.unread), ' ', h('span', { class: 'muted small' }, f.guardians ? t('hub.nGuardians', { n: f.guardians }) : t('hub.noGuardian')))), h('div', { class: 'muted small' }, f.last || t('hub.noMessages'))))) : empty(t('teacher.noStudents')));
}

export async function familyThread({ params }) {
  const { id, uid } = params, base = `/teacher/classes/${id}/students/${uid}/messages`;
  const r = await get(base);
  return threadView({ mineRole: 'teacher', title: t('hub.familyInbox'), back: `#/t/class/${id}/families`, load: async () => ({ ...(await get(base)), canSend: r.guardians > 0 }), send: (body) => post(base, { body }) });
}
