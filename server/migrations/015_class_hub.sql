-- 015: thông báo lớp, hộp thư giáo viên ↔ giám hộ theo từng học viên, chỉ mục cho bảng điều khiển giáo viên.
CREATE TABLE class_announcements (
  id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, class_id TEXT NOT NULL, author_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 80), body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  pinned INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, deleted_at TEXT,
  FOREIGN KEY (tenant_id, class_id) REFERENCES classes(tenant_id, id)
);
CREATE INDEX ann_class ON class_announcements(class_id, created_at DESC) WHERE deleted_at IS NULL;

-- Một «luồng» = (lớp, học viên); người tham gia = giáo viên của lớp + các giám hộ active của học viên. Học viên KHÔNG tham gia (an toàn trẻ em).
CREATE TABLE family_messages (
  id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, class_id TEXT NOT NULL, learner_id TEXT NOT NULL REFERENCES users(id),
  sender_id TEXT NOT NULL REFERENCES users(id), sender_role TEXT NOT NULL CHECK (sender_role IN ('teacher','guardian')),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 1000), created_at TEXT NOT NULL, hidden_at TEXT,
  FOREIGN KEY (tenant_id, class_id) REFERENCES classes(tenant_id, id)
);
CREATE INDEX family_thread ON family_messages(class_id, learner_id, created_at);
CREATE TABLE family_reads (
  user_id TEXT NOT NULL REFERENCES users(id), class_id TEXT NOT NULL, learner_id TEXT NOT NULL, seen_at TEXT NOT NULL,
  PRIMARY KEY (user_id, class_id, learner_id)
);
INSERT INTO pii_columns(tbl,col,level) VALUES ('family_messages','body','high');

CREATE INDEX IF NOT EXISTS assignments_class ON assignments(class_id, created_at DESC);
CREATE INDEX IF NOT EXISTS assessments_class ON assessments(class_id, created_at DESC);
CREATE INDEX IF NOT EXISTS attempts_user ON attempts(user_id, assessment_id);
