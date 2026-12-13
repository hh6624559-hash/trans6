import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp, registerAdult, makeAdmin, makeApprovedTeacher, makeClass } from './helpers.js';

let t, admin, teacher, klass, g, g2, kid, other;
before(async () => {
  t = await createTestApp();
  admin = await makeAdmin(t);
  teacher = await makeApprovedTeacher(t, admin);
  klass = await makeClass(t, teacher, [{ displayName: 'Nhỏ', birthYm: '2018-04' }, { displayName: 'Teen', birthYm: '2010-02' }], 'Lớp A');
  kid = klass.students[0];
  const inv = teacher.must(await teacher.post(`/teacher/classes/${klass.cls.id}/students/${kid.id}/guardian-invite`, {}));
  g = await registerAdult(t, { role: 'guardian' });
  g.must(await g.post('/guardian/link', { code: inv.code }));
  g.must(await g.post('/auth/switch-tenant', { tenantId: teacher.tenantId }));
  other = await makeClass(t, teacher, [{ displayName: 'Khác', birthYm: '2011-01' }], 'Lớp B');
});
after(async () => { await t.close(); });

test('thông báo lớp: giáo viên gửi → học viên + giám hộ thấy; người ngoài lớp không đọc được', async () => {
  const r = teacher.must(await teacher.post(`/teacher/classes/${klass.cls.id}/announcements`, { title: 'Nghỉ lễ', body: 'Thứ Hai nghỉ học.', pinned: true }), 201);
  assert.ok(r.recipients >= 2);
  const mine = kid.must(await kid.get('/me/classes'));
  assert.equal(mine.classes.length, 1); assert.equal(mine.classes[0].announcements, 1);
  const det = kid.must(await kid.get(`/me/classes/${klass.cls.id}`));
  assert.equal(det.announcements[0].title, 'Nghỉ lễ'); assert.equal(det.teacher.length > 0, true);
  const gn = g.must(await g.get('/me/notifications'));
  assert.ok(gn.notifications.some((n) => n.kind === 'announcement_new'));
  assert.equal((await klass.students[1].get(`/me/classes/${other.cls.id}`)).status, 404, 'không phải thành viên → 404');
  assert.ok((await g.get(`/teacher/classes/${klass.cls.id}/announcements`)).status >= 400, 'giám hộ không dùng được route giáo viên');
});

test('gửi thông báo cho nhiều lớp cùng lúc; lớp của người khác bị bỏ qua', async () => {
  const r = teacher.must(await teacher.post('/teacher/announcements', { classIds: [klass.cls.id, other.cls.id], title: 'Họp phụ huynh', body: 'Thứ Sáu 18h.' }), 201);
  assert.equal(r.sent.length, 2);
  const t2 = await makeApprovedTeacher(t, admin);
  assert.equal((await t2.post('/teacher/announcements', { classIds: [klass.cls.id], title: 'x', body: 'y' })).status, 404);
});

test('hộp thư giáo viên ↔ giám hộ theo học viên; học viên không tham gia; chưa đọc đúng', async () => {
  const c = klass.cls.id;
  teacher.must(await teacher.post(`/teacher/classes/${c}/students/${kid.id}/messages`, { body: 'Bé tiến bộ rất tốt.' }), 201);
  const th = g.must(await g.get(`/guardian/children/${kid.id}/threads`));
  assert.equal(th.threads.find((x) => x.classId === c).unread, 1);
  const msgs = g.must(await g.get(`/guardian/children/${kid.id}/classes/${c}/messages`));
  assert.equal(msgs.messages.length, 1); assert.equal(msgs.messages[0].role, 'teacher');
  assert.equal(g.must(await g.get(`/guardian/children/${kid.id}/threads`)).threads.find((x) => x.classId === c).unread, 0);
  g.must(await g.post(`/guardian/children/${kid.id}/classes/${c}/messages`, { body: 'Cảm ơn cô ạ.' }), 201);
  const fam = teacher.must(await teacher.get(`/teacher/classes/${c}/families`));
  assert.equal(fam.families.find((x) => x.id === kid.id).unread, 1);
  assert.equal(teacher.must(await teacher.get(`/teacher/classes/${c}/students/${kid.id}/messages`)).messages.length, 2);
  assert.equal(teacher.must(await teacher.get(`/teacher/classes/${c}/families`)).families.find((x) => x.id === kid.id).unread, 0);
  assert.ok((await kid.get(`/teacher/classes/${c}/students/${kid.id}/messages`)).status >= 400, 'học viên không đọc được hộp thư');
  assert.ok((await kid.post(`/teacher/classes/${c}/students/${kid.id}/messages`, { body: 'hi' })).status >= 400);
  const stranger = await registerAdult(t, { role: 'guardian' });
  assert.ok((await stranger.get(`/guardian/children/${kid.id}/threads`)).status >= 400, 'giám hộ lạ không vào được');
  // học viên thứ hai chưa có giám hộ → không gửi được
  const r = await teacher.post(`/teacher/classes/${c}/students/${klass.students[1].id}/messages`, { body: 'xin chào' });
  assert.equal(r.status, 422);
});

test('giám hộ tắt nhắn tin → không gửi được; broadcast cả lớp chỉ tới học viên có giám hộ', async () => {
  const c = klass.cls.id;
  const b = teacher.must(await teacher.post(`/teacher/classes/${c}/families/broadcast`, { body: 'Nhắc nộp bài tuần này.' }), 201);
  assert.equal(b.threads, 1); assert.equal(b.skipped, 1);
  t.db.run('UPDATE guardian_links SET messaging_enabled=0 WHERE learner_id=?', kid.id);
  assert.equal((await g.post(`/guardian/children/${kid.id}/classes/${c}/messages`, { body: 'x' })).status, 403);
  assert.equal((await teacher.post(`/teacher/classes/${c}/students/${kid.id}/messages`, { body: 'x' })).status, 422);
  t.db.run('UPDATE guardian_links SET messaging_enabled=1 WHERE learner_id=?', kid.id);
});

test('giám hộ xem bài giao, hạn nộp, điểm của con', async () => {
  const c = klass.cls.id;
  teacher.must(await teacher.post(`/teacher/classes/${c}/assignments`, { title: 'Từ tuần 1', lemmas: ['apple', 'book', 'cat'], dueAt: new Date(t.clock.ms() + 3 * 86400e3).toISOString() }), 201);
  const w = g.must(await g.get(`/guardian/children/${kid.id}/classwork`));
  assert.equal(w.classes.length, 1);
  assert.equal(w.classes[0].announcements.length >= 1, true);
  assert.ok(w.classes[0].assignments.length >= 1, 'bài giao hiện cho giám hộ');
  assert.ok(t.db.get("SELECT COUNT(*) AS n FROM data_access_log WHERE subject_id=? AND what='classwork'", kid.id).n >= 1, 'ghi nhật ký truy cập');
  assert.ok((await (await registerAdult(t, { role: 'guardian' })).get(`/guardian/children/${kid.id}/classwork`)).status >= 400);
});

test('bảng điều khiển giáo viên + nhân bài giao sang lớp khác', async () => {
  const ov = teacher.must(await teacher.get('/teacher/overview'));
  assert.equal(ov.totals.classes, 2); assert.ok(ov.totals.students >= 3);
  assert.ok(ov.care.length >= 1, 'học viên chưa bắt đầu cần quan tâm');
  const a = t.db.get('SELECT id FROM assignments WHERE class_id=?', klass.cls.id);
  const cl = teacher.must(await teacher.post(`/teacher/assignments/${a.id}/clone`, { classIds: [other.cls.id] }), 201);
  assert.equal(cl.cloned[0].recipients, 1);
  assert.equal(teacher.must(await other.students[0].get(`/me/classes/${other.cls.id}`)).assignments.length, 1);
  const t2 = await makeApprovedTeacher(t, admin);
  assert.equal((await t2.post(`/teacher/assignments/${a.id}/clone`, { classIds: [other.cls.id] })).status, 404);
  assert.equal(teacher.must(await t2.get('/teacher/overview')).totals.classes, 0);
});

test('thêm 150 học viên một lượt, tải danh sách lớp nhanh (batch, không N+1), đặt lại PIN cả lớp', async () => {
  const cls = teacher.must(await teacher.post('/teacher/classes', { name: 'Lớp lớn' }), 201);
  const students = Array.from({ length: 150 }, (_, i) => ({ displayName: `HS ${i + 1}`, birthYm: '2012-05' }));
  const t0 = Date.now();
  const made = teacher.must(await teacher.post(`/teacher/classes/${cls.id}/students`, { students, attestation: true }), 201);
  const addMs = Date.now() - t0;
  assert.equal(made.credentials.length, 150);
  const t1 = Date.now();
  const det = teacher.must(await teacher.get(`/teacher/classes/${cls.id}`));
  const listMs = Date.now() - t1;
  assert.equal(det.roster.length, 150);
  assert.ok(det.roster.every((x) => x.hints.some((h) => h.key === 'not_started')));
  assert.ok(listMs < 1500, `danh sách lớp 150 học viên mất ${listMs}ms`);
  console.log(`      thêm 150 HS: ${addMs}ms · tải danh sách: ${listMs}ms`);
  const pin = teacher.must(await teacher.post(`/teacher/classes/${cls.id}/reset-pins`, {}));
  assert.equal(pin.credentials.length, 150);
  const sc = t.client('x'); sc.must(await sc.post('/auth/login-class', { classCode: pin.classCode, username: pin.credentials[7].username, pin: pin.credentials[7].pin }));
  const old = t.client('y'); assert.ok((await old.post('/auth/login-class', { classCode: made.classCode, username: made.credentials[7].username, pin: made.credentials[7].pin })).status >= 400, 'PIN cũ hết hiệu lực');
});
