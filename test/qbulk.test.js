import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp, makeAdmin, makeApprovedTeacher } from './helpers.js';

let t, teacher;
before(async () => {
  t = await createTestApp();
  teacher = await makeApprovedTeacher(t, await makeAdmin(t));
});
after(async () => { await t.close(); });

const mk = async (i, to = []) => {
  const q = teacher.must(await teacher.post('/teacher/questions', { type: 'mcq_single', body: { stem: `Bulk ${i}: chọn đúng`, options: [`a${i}`, `b${i}`, `c${i}`, `d${i}`] }, answerKey: { correctIndex: 1 }, cefr: i % 2 ? 'A1' : 'B1', topic: 'bulk' }), 201);
  for (const s of to) teacher.must(await teacher.post(`/teacher/question-versions/${q.id}/transition`, { to: s }));
  return q;
};
const list = async (qs = '') => teacher.must(await teacher.get(`/teacher/questions?limit=500${qs}`));

test('xóa hàng loạt theo danh sách id: nháp xóa hẳn, đã xuất bản chỉ gỡ (retired)', async () => {
  const d = [await mk(1), await mk(2)];
  const p = await mk(3, ['in_review', 'approved', 'published']);
  const r = teacher.must(await teacher.post('/teacher/questions/bulk-delete', { ids: [...d, p].map((x) => x.id) }));
  assert.equal(r.deleted, 2); assert.equal(r.retired, 1); assert.equal(r.requested, 3);
  const ids = (await list()).questions.map((q) => q.id);
  for (const x of [...d, p]) assert.equal(ids.includes(x.id), false, 'ẩn khỏi danh sách mặc định');
  const again = teacher.must(await teacher.post('/teacher/questions/bulk-delete', { ids: [p.id] }));
  assert.equal(again.deleted + again.retired, 0);
});

test('xóa theo bộ lọc: chọn tất cả câu khớp (kể cả ngoài trang hiện tại)', async () => {
  for (let i = 10; i < 16; i++) await mk(i);
  const before = (await list('&cefr=B1&status=draft')).total;
  assert.ok(before >= 3);
  const r = teacher.must(await teacher.post('/teacher/questions/bulk-delete', { filter: { cefr: 'B1', status: 'draft' } }));
  assert.equal(r.deleted, before);
  assert.equal((await list('&cefr=B1&status=draft')).total, 0);
  assert.ok((await list('&cefr=A1&status=draft')).total >= 3, 'không đụng câu khác bộ lọc');
});

test('phân trang + validate: ids XOR filter; người khác không xóa được', async () => {
  const page = await list('&limit=2&offset=0');
  assert.equal(page.questions.length <= 2, true);
  assert.equal((await teacher.post('/teacher/questions/bulk-delete', {})).status, 400);
  assert.equal((await teacher.post('/teacher/questions/bulk-delete', { ids: [crypto.randomUUID()], filter: {} })).status, 400);
  const x = await makeApprovedTeacher(t, await makeAdmin(t)).catch(() => null);
  if (x) { const q = await mk(99); const r = x.must ? await x.post('/teacher/questions/bulk-delete', { ids: [q.id] }) : null; if (r) assert.equal(r.status === 200 ? r.data.deleted : 0, 0); }
});

test('ra đề theo từ: phủ ĐỦ mọi từ đã tích — từ AI bỏ sót được chạy bù; lọc word_mismatch', async () => {
  let n = 0, skipOnce = null;
  const gemini = { async complete({ user }) {
    const d = JSON.parse(/<data>([\s\S]*)<\/data>/.exec(user)[1]);
    if (d.words) {
      const ws = d.words.filter((w, i) => !(d.round === 1 && i === d.words.length - 1 && (skipOnce = w.lemma)));
      const qs = ws.flatMap((w) => Array.from({ length: w.count }, () => ({ word: w.lemma, stem: `Câu ${n++} ___ ok`, options: ['a', 'b', 'c', 'd'], correctIndex: 2, explanationEn: 'x' })));
      qs.push({ word: 'zzz-not-asked', stem: `Câu ${n++} ___ lạ`, options: ['a', 'b', 'c', 'd'], correctIndex: 2, explanationEn: 'x' });
      return { text: JSON.stringify({ questions: qs }), tokensIn: 5, tokensOut: 5 };
    }
    if (d.items) return { text: JSON.stringify({ answers: d.items.map((x) => ({ i: x.i, answerIndex: 2 })) }), tokensIn: 5, tokensOut: 5 };
    return { text: JSON.stringify({ answerIndex: 2, confidence: 0.9 }), tokensIn: 5, tokensOut: 5 };
  } };
  const t8 = await createTestApp({ env: { GEMINI_API_KEY: 'AIzaFAKEKEYFORTESTING1234567890', AI_GATEWAY: 'true', AI_JOB_WORKERS: '2' }, extra: { aiAdapters: { gemini }, aiSleep: async () => {} } });
  try {
    const tc = await makeApprovedTeacher(t8, await makeAdmin(t8));
    tc.must(await tc.put('/admin/ai/settings', { enabled: true }));
    const ids = t8.db.all("SELECT id FROM senses WHERE status='published' AND owner_tenant_id IS NULL ORDER BY id LIMIT 6").map((r) => r.id);
    assert.equal((await tc.post('/teacher/ai/vocab-jobs', { senseIds: ids, perWord: 9 })).status, 400);
    const r = tc.must(await tc.post('/teacher/ai/vocab-jobs', { senseIds: ids, perWord: 2, cefr: 'B1', difficulty: 'hard', request: 'chủ đề công sở' }), 202);
    let j; for (let i = 0; i < 400; i++) { j = tc.must(await tc.get(`/teacher/ai/jobs/${r.jobId}`)); if (j.state !== 'RUNNING') break; await new Promise((x) => setTimeout(x, 25)); }
    assert.equal(j.state, 'DONE'); assert.equal(j.meta.missingCount, 0); assert.equal(j.meta.covered, 6); assert.equal(j.meta.rounds, 2, 'vòng 2 chạy bù từ bị bỏ sót');
    assert.ok(skipOnce);
    assert.equal(j.ok, 12, '6 từ × 2 câu, câu của từ không được yêu cầu bị loại');
    assert.ok(j.rejected >= 1);
    assert.equal(t8.db.get("SELECT COUNT(*) AS n FROM question_versions WHERE source='ai' AND status='published'").n, 12);
  } finally { await t8.close(); }
});
