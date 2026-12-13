/**
 * hub.js – «trung tâm lớp»: thông báo lớp, hộp thư giáo viên ↔ giám hộ (theo từng học viên),
 * lớp của học viên, bài/điểm của con cho giám hộ, bảng điều khiển + thao tác hàng loạt cho giáo viên.
 * An toàn trẻ em: học viên KHÔNG nhắn tin riêng với người lớn; hộp thư chỉ giữa giáo viên và giám hộ.
 */
import { s } from '../lib/validate.js';
import { err } from '../lib/errors.js';
import { uuidv7 } from '../lib/ids.js';
import { ageBand } from '../lib/policy.js';

const clean = (t) => String(t).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/g, '').trim();
const IN = (n) => Array.from({ length: n }, () => '?').join(',');

export function register(r, d) {
  const { db, clock, audit } = d;

  const loadClass = (ctx) => {
    const c = db.get('SELECT * FROM classes WHERE id=?', ctx.params.id);
    if (!c) throw err('NOT_FOUND');
    return { tenantId: c.tenant_id, classId: c.id, hideExistence: true, row: c };
  };
  const loadMyClass = (ctx) => {
    const c = db.get("SELECT c.* FROM classes c JOIN class_members m ON m.class_id=c.id AND m.user_id=? AND m.status='active' WHERE c.id=?", ctx.user.id, ctx.params.id);
    if (!c) throw err('NOT_FOUND');
    return { tenantId: c.tenant_id, classId: c.id, hideExistence: true, row: c };
  };
  const loadLink = (ctx) => {
    const l = db.get("SELECT * FROM guardian_links WHERE guardian_id=? AND learner_id=? AND status='active'", ctx.user.id, ctx.params.id);
    if (!l) throw err('NOT_FOUND');
    if (l.tenant_id !== ctx.actor.tenantId) throw err('TENANT_MISMATCH', { messageKey: 'error.SWITCH_TENANT', params: { tenantId: l.tenant_id } });
    return { tenantId: l.tenant_id, ownerId: l.learner_id, hideExistence: true, row: l };
  };
  const nameOf = (uid) => db.get('SELECT display_name AS n FROM users WHERE id=?', uid)?.n ?? '';
  const guardiansOf = (learnerIds) => (learnerIds.length
    ? db.all(`SELECT guardian_id AS gid, learner_id AS lid FROM guardian_links WHERE status='active' AND learner_id IN (${IN(learnerIds.length)})`, ...learnerIds) : []);
  const insNotif = (tenantId, userIds, kind, params) => {
    const now = clock.iso(), p = JSON.stringify(params);
    for (const u of new Set(userIds)) db.run('INSERT INTO notifications(id,tenant_id,user_id,kind,params,created_at) VALUES(?,?,?,?,?,?)', uuidv7(), tenantId, u, kind, p, now);
  };
  const activeLearners = (classId) => db.all("SELECT m.user_id AS id, u.birth_ym FROM class_members m JOIN users u ON u.id=m.user_id WHERE m.class_id=? AND m.status='active' AND m.role='learner'", classId);
  const annRow = (a) => ({ id: a.id, title: a.title, body: a.body, pinned: !!a.pinned, createdAt: a.created_at, author: a.author ?? undefined });
  const annList = (classId, limit = 30) => db.all('SELECT a.*, u.display_name AS author FROM class_announcements a JOIN users u ON u.id=a.author_id WHERE a.class_id=? AND a.deleted_at IS NULL ORDER BY a.pinned DESC, a.created_at DESC LIMIT ?', classId, limit).map(annRow);

  // ---------- thông báo lớp ----------
  const ANN = s.object({ title: s.string({ min: 1, max: 80 }), body: s.string({ min: 1, max: 2000 }), pinned: s.boolean().optional() });

  function postAnnouncement(c, authorId, b, requestId) {
    const id = uuidv7(), title = clean(b.title), body = clean(b.body);
    if (!title || !body) throw err('VALIDATION_ERROR');
    db.run('INSERT INTO class_announcements(id,tenant_id,class_id,author_id,title,body,pinned,created_at) VALUES(?,?,?,?,?,?,?,?)', id, c.tenant_id, c.id, authorId, title, body, b.pinned ? 1 : 0, clock.iso());
    const learners = activeLearners(c.id), now = clock.now();
    const targets = learners.filter((l) => ageBand(l.birth_ym, now) !== 'u13').map((l) => l.id);                   // trẻ <13: thông báo đi qua giám hộ
    targets.push(...guardiansOf(learners.map((l) => l.id)).map((g) => g.gid));
    insNotif(c.tenant_id, targets, 'announcement_new', { title, className: c.name, classId: c.id });
    audit.write({ tenantId: c.tenant_id, actorId: authorId, action: 'class.announce', targetType: 'class', targetId: c.id, diff: { recipients: new Set(targets).size }, requestId });
    return { id, recipients: new Set(targets).size };
  }

  r.post('/teacher/classes/:id/announcements', { action: 'class.announce', resource: loadClass, idem: true, rate: [{ name: 'announce', by: 'user', limit: 60, windowSec: 3600 }], body: ANN },
    (ctx) => db.tx(() => ({ status: 201, __raw: true, data: postAnnouncement(ctx.resource.row, ctx.user.id, ctx.body, ctx.requestId) })));

  /** Gửi cùng một thông báo cho NHIỀU lớp chỉ bằng một thao tác. */
  r.post('/teacher/announcements', { action: 'teacher.overview', idem: true, rate: [{ name: 'announce', by: 'user', limit: 60, windowSec: 3600 }], body: s.object({ classIds: s.array(s.uuid(), { min: 1, max: 30 }), title: s.string({ min: 1, max: 80 }), body: s.string({ min: 1, max: 2000 }), pinned: s.boolean().optional() }) },
    (ctx) => db.tx(() => {
      const out = [];
      for (const id of ctx.body.classIds) {
        const c = db.get("SELECT * FROM classes WHERE id=? AND teacher_id=? AND tenant_id=? AND status='active'", id, ctx.user.id, ctx.actor.tenantId);
        if (c) out.push({ classId: id, ...postAnnouncement(c, ctx.user.id, ctx.body, ctx.requestId) });
      }
      if (!out.length) throw err('NOT_FOUND');
      return { status: 201, __raw: true, data: { sent: out } };
    }));

  r.get('/teacher/classes/:id/announcements', { action: 'class.read', resource: loadClass }, (ctx) => ({ announcements: annList(ctx.params.id, 100) }));
  r.delete('/teacher/classes/:id/announcements/:aid', { action: 'class.announce', resource: loadClass, idem: true }, (ctx) => {
    const n = db.run('UPDATE class_announcements SET deleted_at=? WHERE id=? AND class_id=? AND deleted_at IS NULL', clock.iso(), ctx.params.aid, ctx.params.id).changes;
    if (!n) throw err('NOT_FOUND');
    return { ok: true };
  });

  // ---------- hộp thư giáo viên ↔ giám hộ (theo học viên) ----------
  const threadMsgs = (classId, learnerId, limit = 100) => db.all(
    `SELECT f.id, f.sender_id AS senderId, f.sender_role AS role, f.body, f.created_at AS createdAt, u.display_name AS senderName
     FROM family_messages f JOIN users u ON u.id=f.sender_id WHERE f.class_id=? AND f.learner_id=? AND f.hidden_at IS NULL ORDER BY f.created_at DESC LIMIT ?`, classId, learnerId, limit).reverse();
  const markRead = (uid, classId, learnerId) => db.run('INSERT INTO family_reads(user_id,class_id,learner_id,seen_at) VALUES(?,?,?,?) ON CONFLICT(user_id,class_id,learner_id) DO UPDATE SET seen_at=excluded.seen_at', uid, classId, learnerId, clock.iso());
  const MSG = s.object({ body: s.string({ min: 1, max: 1000 }) });
  const MSG_RATE = [{ name: 'family_msg', by: 'user', limit: 60, windowSec: 3600 }];

  // Giáo viên: tổng quan các luồng của lớp (mỗi học viên một luồng) — một truy vấn, không N+1
  r.get('/teacher/classes/:id/families', { action: 'family.message', resource: loadClass }, (ctx) => {
    const cid = ctx.params.id, uid = ctx.user.id;
    const rows = db.all(`SELECT u.id, u.display_name AS name,
        (SELECT COUNT(*) FROM guardian_links g WHERE g.learner_id=u.id AND g.status='active') AS guardians,
        (SELECT body FROM family_messages f WHERE f.class_id=? AND f.learner_id=u.id AND f.hidden_at IS NULL ORDER BY f.created_at DESC LIMIT 1) AS last,
        (SELECT MAX(created_at) FROM family_messages f WHERE f.class_id=? AND f.learner_id=u.id AND f.hidden_at IS NULL) AS lastAt,
        (SELECT COUNT(*) FROM family_messages f WHERE f.class_id=? AND f.learner_id=u.id AND f.hidden_at IS NULL AND f.sender_role='guardian'
           AND f.created_at > COALESCE((SELECT seen_at FROM family_reads x WHERE x.user_id=? AND x.class_id=? AND x.learner_id=u.id),'')) AS unread
      FROM class_members m JOIN users u ON u.id=m.user_id WHERE m.class_id=? AND m.status='active' AND m.role='learner' ORDER BY unread DESC, u.display_name`, cid, cid, cid, uid, cid, cid);
    return { families: rows };
  });

  const teacherThread = (ctx) => {
    const c = ctx.resource.row;
    if (!db.get("SELECT 1 FROM class_members WHERE class_id=? AND user_id=? AND status='active' AND role='learner'", c.id, ctx.params.uid)) throw err('NOT_FOUND');
    return c;
  };
  r.get('/teacher/classes/:id/students/:uid/messages', { action: 'family.message', resource: loadClass }, (ctx) => {
    const c = teacherThread(ctx);
    markRead(ctx.user.id, c.id, ctx.params.uid);
    return { messages: threadMsgs(c.id, ctx.params.uid), guardians: db.get("SELECT COUNT(*) AS n FROM guardian_links WHERE learner_id=? AND status='active'", ctx.params.uid).n };
  });
  r.post('/teacher/classes/:id/students/:uid/messages', { action: 'family.message', resource: loadClass, idem: true, rate: MSG_RATE, body: MSG }, (ctx) => db.tx(() => {
    const c = teacherThread(ctx), body = clean(ctx.body.body);
    if (!body) throw err('VALIDATION_ERROR');
    const gs = guardiansOf([ctx.params.uid]).filter((g) => db.get('SELECT messaging_enabled AS m FROM guardian_links WHERE guardian_id=? AND learner_id=?', g.gid, g.lid).m);
    if (!gs.length) throw err('BUSINESS_RULE_VIOLATION', { messageKey: 'error.NO_GUARDIAN' });
    const id = uuidv7();
    db.run('INSERT INTO family_messages(id,tenant_id,class_id,learner_id,sender_id,sender_role,body,created_at) VALUES(?,?,?,?,?,?,?,?)', id, c.tenant_id, c.id, ctx.params.uid, ctx.user.id, 'teacher', body, clock.iso());
    markRead(ctx.user.id, c.id, ctx.params.uid);
    insNotif(c.tenant_id, gs.map((g) => g.gid), 'family_message', { className: c.name, from: nameOf(ctx.user.id), childId: ctx.params.uid, classId: c.id });
    return { status: 201, __raw: true, data: { id } };
  }));

  /** Giáo viên nhắn cùng một nội dung tới giám hộ của NHIỀU học viên (hoặc cả lớp) — mỗi học viên một luồng riêng. */
  r.post('/teacher/classes/:id/families/broadcast', { action: 'family.message', resource: loadClass, idem: true, rate: [{ name: 'family_bcast', by: 'user', limit: 20, windowSec: 3600 }],
    body: s.object({ body: s.string({ min: 1, max: 1000 }), learnerIds: s.array(s.uuid(), { max: 300 }).optional() }) }, (ctx) => db.tx(() => {
    const c = ctx.resource.row, body = clean(ctx.body.body);
    if (!body) throw err('VALIDATION_ERROR');
    const all = activeLearners(c.id).map((l) => l.id), want = ctx.body.learnerIds?.length ? all.filter((x) => ctx.body.learnerIds.includes(x)) : all;
    const links = guardiansOf(want).filter((g) => db.get('SELECT messaging_enabled AS m FROM guardian_links WHERE guardian_id=? AND learner_id=?', g.gid, g.lid).m);
    const covered = new Set(links.map((g) => g.lid));
    for (const lid of covered) db.run('INSERT INTO family_messages(id,tenant_id,class_id,learner_id,sender_id,sender_role,body,created_at) VALUES(?,?,?,?,?,?,?,?)', uuidv7(), c.tenant_id, c.id, lid, ctx.user.id, 'teacher', body, clock.iso());
    insNotif(c.tenant_id, links.map((g) => g.gid), 'family_message', { className: c.name, from: nameOf(ctx.user.id), classId: c.id });
    audit.write({ tenantId: c.tenant_id, actorId: ctx.user.id, action: 'family.broadcast', targetType: 'class', targetId: c.id, diff: { threads: covered.size }, requestId: ctx.requestId });
    return { status: 201, __raw: true, data: { threads: covered.size, skipped: want.length - covered.size } };
  }));

  // Giám hộ: các luồng của con (mỗi lớp của con một luồng)
  r.get('/guardian/children/:id/threads', { action: 'guardian.message', resource: loadLink }, (ctx) => {
    const lid = ctx.params.id, me = ctx.user.id;
    return { messaging: !!ctx.resource.row.messaging_enabled, threads: db.all(`SELECT c.id AS classId, c.name AS className, t.display_name AS teacher,
        (SELECT body FROM family_messages f WHERE f.class_id=c.id AND f.learner_id=? AND f.hidden_at IS NULL ORDER BY f.created_at DESC LIMIT 1) AS last,
        (SELECT COUNT(*) FROM family_messages f WHERE f.class_id=c.id AND f.learner_id=? AND f.hidden_at IS NULL AND f.sender_role='teacher'
           AND f.created_at > COALESCE((SELECT seen_at FROM family_reads x WHERE x.user_id=? AND x.class_id=c.id AND x.learner_id=?),'')) AS unread
      FROM class_members m JOIN classes c ON c.id=m.class_id JOIN users t ON t.id=c.teacher_id
      WHERE m.user_id=? AND m.status='active' AND c.teacher_id<>? AND c.status='active' ORDER BY c.name`, lid, lid, me, lid, lid, me) };
  });
  const guardThread = (ctx) => {
    const c = db.get("SELECT c.* FROM classes c JOIN class_members m ON m.class_id=c.id AND m.user_id=? AND m.status='active' WHERE c.id=? AND c.teacher_id<>?", ctx.params.id, ctx.params.cid, ctx.user.id);
    if (!c) throw err('NOT_FOUND');
    return c;
  };
  r.get('/guardian/children/:id/classes/:cid/messages', { action: 'guardian.message', resource: loadLink }, (ctx) => {
    const c = guardThread(ctx);
    markRead(ctx.user.id, c.id, ctx.params.id);
    return { messages: threadMsgs(c.id, ctx.params.id), teacher: db.get('SELECT display_name AS name FROM users WHERE id=?', c.teacher_id).name, canSend: !!ctx.resource.row.messaging_enabled };
  });
  r.post('/guardian/children/:id/classes/:cid/messages', { action: 'guardian.message', resource: loadLink, idem: true, rate: MSG_RATE, body: MSG }, (ctx) => db.tx(() => {
    const c = guardThread(ctx), body = clean(ctx.body.body);
    if (!body) throw err('VALIDATION_ERROR');
    if (!ctx.resource.row.messaging_enabled) throw err('FORBIDDEN', { messageKey: 'error.MESSAGING_OFF' });
    const id = uuidv7();
    db.run('INSERT INTO family_messages(id,tenant_id,class_id,learner_id,sender_id,sender_role,body,created_at) VALUES(?,?,?,?,?,?,?,?)', id, c.tenant_id, c.id, ctx.params.id, ctx.user.id, 'guardian', body, clock.iso());
    markRead(ctx.user.id, c.id, ctx.params.id);
    insNotif(c.tenant_id, [c.teacher_id], 'family_message_in', { className: c.name, childId: ctx.params.id, classId: c.id, from: nameOf(ctx.user.id) });
    return { status: 201, __raw: true, data: { id } };
  }));

  // ---------- lớp của học viên (tách khỏi phần học cá nhân) ----------
  const classSessions = (classId, limit = 10) => db.all("SELECT id,title,starts_at AS startsAt,duration_min AS durationMin,state,room_url AS roomUrl FROM classroom_sessions WHERE class_id=? AND state IN ('SCHEDULED','READY','LIVE') ORDER BY starts_at LIMIT ?", classId, limit);
  const classAssignments = (classId, uid) => db.all(`SELECT lc.id AS collectionId, lc.title, a.due_at AS dueAt,
      (SELECT COUNT(*) FROM collection_items ci WHERE ci.collection_id=lc.id) AS words,
      (SELECT COUNT(*) FROM collection_items ci JOIN learner_sense_state st ON st.sense_id=ci.sense_id AND st.user_id=lc.owner_id WHERE ci.collection_id=lc.id) AS started
    FROM learner_collections lc JOIN assignments a ON a.id=lc.assignment_id WHERE a.class_id=? AND lc.owner_id=? AND lc.locked=1 ORDER BY a.due_at IS NULL, a.due_at`, classId, uid);
  const classExams = (classId, uid) => db.all(`SELECT a.id, a.title, a.kind, a.opens_at AS opensAt, a.closes_at AS closesAt, a.duration_min AS durationMin, a.max_attempts AS maxAttempts,
      (SELECT COUNT(*) FROM attempts t WHERE t.assessment_id=a.id AND t.user_id=?) AS attempts,
      (SELECT MAX(100.0*g.score/NULLIF(g.max_score,0)) FROM attempts t JOIN grading_results g ON g.attempt_id=t.id WHERE t.assessment_id=a.id AND t.user_id=? AND t.state='GRADED') AS bestPct
    FROM assessments a WHERE a.class_id=? AND a.status='published' ORDER BY a.created_at DESC`, uid, uid, classId).map((x) => ({ ...x, bestPct: x.bestPct == null ? null : Math.round(x.bestPct) }));

  r.get('/me/classes', { action: 'class.list_mine' }, (ctx) => ({
    classes: db.all(`SELECT c.id, c.name, t.display_name AS teacher,
        (SELECT COUNT(*) FROM class_announcements n WHERE n.class_id=c.id AND n.deleted_at IS NULL) AS announcements,
        (SELECT COUNT(*) FROM learner_collections lc JOIN assignments a ON a.id=lc.assignment_id WHERE a.class_id=c.id AND lc.owner_id=? AND lc.locked=1 AND lc.status='active') AS assignments,
        (SELECT MIN(starts_at) FROM classroom_sessions s WHERE s.class_id=c.id AND s.state IN ('SCHEDULED','READY','LIVE') AND s.starts_at>=?) AS nextSession
      FROM class_members m JOIN classes c ON c.id=m.class_id JOIN users t ON t.id=c.teacher_id
      WHERE m.user_id=? AND m.status='active' AND c.status='active' AND c.teacher_id NOT IN (SELECT guardian_id FROM guardian_links WHERE learner_id=?) ORDER BY c.name`,
    ctx.user.id, new Date(clock.ms() - 3600e3).toISOString(), ctx.user.id, ctx.user.id),
  }));

  r.get('/me/classes/:id', { action: 'class.mine', resource: loadMyClass }, (ctx) => {
    const c = ctx.resource.row;
    return { id: c.id, name: c.name, teacher: db.get('SELECT display_name AS name FROM users WHERE id=?', c.teacher_id).name,
      announcements: annList(c.id, 20), assignments: classAssignments(c.id, ctx.user.id), sessions: classSessions(c.id), exams: classExams(c.id, ctx.user.id) };
  });

  // ---------- giám hộ: bài, hạn nộp, điểm của con ----------
  r.get('/guardian/children/:id/classwork', { action: 'guardian.classwork', resource: loadLink }, (ctx) => {
    const lid = ctx.params.id;
    const classes = db.all("SELECT c.id, c.name, t.display_name AS teacher FROM class_members m JOIN classes c ON c.id=m.class_id JOIN users t ON t.id=c.teacher_id WHERE m.user_id=? AND m.status='active' AND c.status='active' AND c.teacher_id<>? ORDER BY c.name", lid, ctx.user.id)
      .map((c) => ({ ...c, announcements: annList(c.id, 5), assignments: classAssignments(c.id, lid), exams: classExams(c.id, lid), sessions: classSessions(c.id, 5) }));
    db.run('INSERT INTO data_access_log(id,tenant_id,subject_id,viewer_id,viewer_role,what,created_at) VALUES(?,?,?,?,?,?,?)', uuidv7(), ctx.resource.tenantId, lid, ctx.user.id, 'guardian', 'classwork', clock.iso());
    return { classes };
  });

  // ---------- giáo viên: bảng điều khiển một lần gọi ----------
  r.get('/teacher/overview', { action: 'teacher.overview' }, (ctx) => {
    const me = ctx.user.id, tid = ctx.actor.tenantId, now = clock.ms();
    const soon = new Date(now + 7 * 86400e3).toISOString(), nowIso = clock.iso();
    const classes = db.all(`SELECT c.id, c.name, c.join_code AS joinCode,
        (SELECT COUNT(*) FROM class_members m WHERE m.class_id=c.id AND m.status='active' AND m.role='learner') AS students,
        (SELECT COUNT(*) FROM assignments a WHERE a.class_id=c.id AND a.status='active') AS assignments,
        (SELECT COUNT(*) FROM assessments x WHERE x.class_id=c.id AND x.status='published') AS exams,
        (SELECT COUNT(*) FROM family_messages f WHERE f.class_id=c.id AND f.hidden_at IS NULL AND f.sender_role='guardian'
           AND f.created_at > COALESCE((SELECT seen_at FROM family_reads x WHERE x.user_id=? AND x.class_id=c.id AND x.learner_id=f.learner_id),'')) AS unreadFamily,
        (SELECT COUNT(*) FROM classroom_sessions s WHERE s.class_id=c.id AND s.state IN ('SCHEDULED','READY','LIVE') AND s.starts_at>=?) AS upcomingSessions
      FROM classes c WHERE c.teacher_id=? AND c.tenant_id=? AND c.status='active' ORDER BY c.name`, me, new Date(now - 3600e3).toISOString(), me, tid);
    // học viên cần quan tâm: không hoạt động ≥ 5 ngày — gom MỘT truy vấn cho mọi lớp
    const cutoff = new Date(now - 5 * 86400e3).toISOString();
    const care = db.all(`SELECT u.id, u.display_name AS name, c.id AS classId, c.name AS className,
        (SELECT MAX(received_at) FROM review_events e WHERE e.user_id=u.id AND e.source IN ('review','game')) AS lastActive
      FROM classes c JOIN class_members m ON m.class_id=c.id AND m.status='active' AND m.role='learner' JOIN users u ON u.id=m.user_id
      WHERE c.teacher_id=? AND c.tenant_id=? AND c.status='active'
      AND COALESCE((SELECT MAX(received_at) FROM review_events e WHERE e.user_id=u.id AND e.source IN ('review','game')),'') < ? ORDER BY lastActive IS NULL DESC, lastActive LIMIT 30`, me, tid, cutoff);
    const dueSoon = db.all("SELECT a.id, a.title, a.due_at AS dueAt, c.id AS classId, c.name AS className FROM assignments a JOIN classes c ON c.id=a.class_id WHERE c.teacher_id=? AND c.tenant_id=? AND a.status='active' AND a.due_at BETWEEN ? AND ? ORDER BY a.due_at LIMIT 20", me, tid, nowIso, soon);
    const grading = db.get("SELECT COUNT(*) AS n FROM attempts t JOIN assessments a ON a.id=t.assessment_id JOIN classes c ON c.id=a.class_id WHERE c.teacher_id=? AND t.state IN ('SUBMITTED','GRADING','GRADING_FAILED')", me).n;
    const upcoming = db.all("SELECT s.id, s.title, s.starts_at AS startsAt, c.id AS classId, c.name AS className FROM classroom_sessions s JOIN classes c ON c.id=s.class_id WHERE c.teacher_id=? AND c.tenant_id=? AND s.state IN ('SCHEDULED','READY','LIVE') AND s.starts_at>=? ORDER BY s.starts_at LIMIT 8", me, tid, new Date(now - 3600e3).toISOString());
    return { classes, care, dueSoon, upcoming, needsGrading: grading, unreadFamily: classes.reduce((x, y) => x + y.unreadFamily, 0), totals: { classes: classes.length, students: classes.reduce((x, y) => x + y.students, 0) } };
  });

  /** Nhân bài giao sang nhiều lớp khác chỉ bằng một thao tác (cùng bộ từ, hạn mới tuỳ chọn). */
  r.post('/teacher/assignments/:aid/clone', { action: 'teacher.overview', idem: true, rate: [{ name: 'asg_clone', by: 'user', limit: 30, windowSec: 3600 }],
    body: s.object({ classIds: s.array(s.uuid(), { min: 1, max: 30 }), dueAt: s.iso().optional(), title: s.string({ min: 1, max: 80 }).optional() }) }, (ctx) => db.tx(() => {
    const src = db.get('SELECT a.* FROM assignments a JOIN classes c ON c.id=a.class_id WHERE a.id=? AND c.teacher_id=? AND c.tenant_id=?', ctx.params.aid, ctx.user.id, ctx.actor.tenantId);
    if (!src) throw err('NOT_FOUND');
    const out = [];
    for (const cid of ctx.body.classIds) {
      const c = db.get("SELECT * FROM classes WHERE id=? AND teacher_id=? AND tenant_id=? AND status='active'", cid, ctx.user.id, ctx.actor.tenantId);
      if (!c) continue;
      const id = uuidv7(), title = ctx.body.title ?? src.title, due = ctx.body.dueAt ?? src.due_at;
      db.run('INSERT INTO assignments(id,tenant_id,class_id,title,due_at,created_by,created_at) VALUES(?,?,?,?,?,?,?)', id, c.tenant_id, c.id, title, due, ctx.user.id, clock.iso());
      db.run('INSERT INTO assignment_items(assignment_id,sense_id,position) SELECT ?,sense_id,position FROM assignment_items WHERE assignment_id=?', id, src.id);
      const members = activeLearners(c.id), now = clock.iso();
      for (const m of members) {
        const col = uuidv7();
        db.run("INSERT INTO learner_collections(id,tenant_id,owner_id,title,source,assignment_id,locked,visibility,status,created_at,updated_at) VALUES(?,?,?,?,'teacher',?,1,'private','active',?,?)", col, c.tenant_id, m.id, title, id, now, now);
        db.run('INSERT INTO collection_items(tenant_id,collection_id,sense_id,position,added_at) SELECT ?,?,sense_id,position,? FROM assignment_items WHERE assignment_id=?', c.tenant_id, col, now, id);
      }
      const now2 = clock.now();
      insNotif(c.tenant_id, [...members.filter((m) => ageBand(m.birth_ym, now2) !== 'u13').map((m) => m.id), ...guardiansOf(members.filter((m) => ageBand(m.birth_ym, now2) === 'u13').map((m) => m.id)).map((g) => g.gid)], 'assignment_new', { title, dueAt: due });
      out.push({ classId: c.id, assignmentId: id, recipients: members.length });
    }
    if (!out.length) throw err('NOT_FOUND');
    audit.write({ tenantId: ctx.actor.tenantId, actorId: ctx.user.id, action: 'assignment.clone', targetType: 'assignment', targetId: src.id, diff: { classes: out.length }, requestId: ctx.requestId });
    return { status: 201, __raw: true, data: { cloned: out } };
  }));
}
