"""E2E: lớp ↔ học sinh ↔ phụ huynh: thông báo, hộp thư, bài/điểm, bảng điều khiển. Chạy: python3 e2e/hub_e2e.py <base_url> [thư_mục_ảnh]"""
import sys, os, re
from playwright.sync_api import sync_playwright
base = sys.argv[1]; out = sys.argv[2] if len(sys.argv) > 2 else '/tmp'
def register(pg, role, email, name, org=None, birth='1990-05'):
    pg.goto(base + '/#/register'); pg.wait_for_selector('#r-role')
    pg.select_option('#r-role', role); pg.fill('#r-name', name); pg.fill('#r-email', email); pg.fill('#r-pw', 'Correct-Horse-9'); pg.fill('#r-birth', birth)
    if org and pg.locator('#r-org').count(): pg.fill('#r-org', org)
    pg.check('#r-terms'); pg.click('button[type=submit]'); pg.wait_for_selector('.topbar')
with sync_playwright() as p:
    b = p.chromium.launch(); errs = []
    def page(w=1200):
        c = b.new_context(viewport={'width': w, 'height': 900}, locale='vi-VN', service_workers='block'); pg = c.new_page()
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and '401' not in m.text and '403' not in m.text and '404' not in m.text else None); return pg
    T = page(); register(T, 'teacher', 'gv@example.com', 'Co Hoa', 'Truong A')
    T.goto(base + '/#/t'); T.wait_for_selector('#tc-n'); T.fill('#tc-n', 'Lop 6A'); T.click('form:has(#tc-n) button[type=submit]'); T.wait_for_selector('#st-l')
    cid = re.search(r'/class/([^/]+)', T.url).group(1)
    T.fill('#st-l', 'Nguyen An, 2013-04'); T.check('#st-a'); T.click('form:has(#st-l) button[type=submit]'); T.wait_for_selector('.banner code, .banner td')
    cells = T.locator('.banner tbody tr').first.locator('td').all_inner_texts(); user, pin = cells[1], cells[2]
    code = T.locator('.banner b').nth(1).inner_text()
    print('TEACHER dashboard h1:', T.inner_text('h1'), '| creds', user, pin, code)
    T.click('button:has-text("mời phụ huynh"), button:has-text("Mời")') if T.locator('button:has-text("mời phụ huynh"), button:has-text("Mời")').count() else None
    inv = T.evaluate("""async (cid) => { const me = await (await fetch('/api/v1/me')).json(); const csrf = me.data.session.csrf;
      const c = await (await fetch(`/api/v1/teacher/classes/${cid}`)).json(); const uid = c.data.roster[0].id;
      const r = await (await fetch(`/api/v1/teacher/classes/${cid}/students/${uid}/guardian-invite`, { method: 'POST', headers: { 'X-CSRF-Token': csrf, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() }, body: '{}' })).json(); return [r.data.code, uid]; }""", cid)
    # thông báo lớp từ trang lớp
    T.goto(base + f'/#/t/class/{cid}'); T.wait_for_selector('#ca-t'); T.fill('#ca-t', 'Nghỉ lễ'); T.fill('#ca-b', 'Thứ Hai nghỉ học nhé các em.'); T.check('#ca-p'); T.click('form:has(#ca-t) button[type=submit]'); T.wait_for_selector('article:has-text("Nghỉ lễ")')
    T.screenshot(path=os.path.join(out, 'hub_teacher_class.png'), full_page=True)
    # phụ huynh
    G = page(); register(G, 'guardian', 'ph@example.com', 'Me Lan', 'Nha Lan')
    G.goto(base + '/#/g'); G.wait_for_selector('#gl-c'); G.fill('#gl-c', inv[0]); G.click('form:has(#gl-c) button[type=submit]'); G.wait_for_timeout(1500)
    G.reload(); G.wait_for_selector('h3:has-text("Nguyen An")'); G.click('h3:has-text("Nguyen An")'); G.wait_for_selector('text=Bài tập và điểm của con')
    G.click('a:has-text("Bài tập và điểm của con")'); G.wait_for_selector('article:has-text("Nghỉ lễ")')
    print('GUARDIAN classwork OK; sees announcement + class', G.locator('h2:has-text("Lop 6A")').count() == 1)
    G.screenshot(path=os.path.join(out, 'hub_guardian_classwork.png'), full_page=True)
    G.click('a:has-text("Nhắn giáo viên")'); G.wait_for_selector('#th-t'); G.fill('#th-t', 'Cảm ơn cô, bé sẽ nộp bài đúng hạn.'); G.click('form:has(#th-t) button[type=submit]'); G.wait_for_selector('.card:has-text("nộp bài đúng hạn")')
    # giáo viên thấy chưa đọc và trả lời
    T.goto(base + '/#/t'); T.wait_for_selector('.stat'); print('TEACHER unread stat:', T.locator('.stat').nth(3).inner_text())
    T.goto(base + f'/#/t/class/{cid}/families'); T.wait_for_selector('a.card:has-text("Nguyen An")'); T.click('a.card:has-text("Nguyen An")'); T.wait_for_selector('#th-t')
    T.fill('#th-t', 'Vâng, cảm ơn phụ huynh.'); T.click('form:has(#th-t) button[type=submit]'); T.wait_for_selector('.card:has-text("cảm ơn phụ huynh")')
    T.screenshot(path=os.path.join(out, 'hub_thread.png'), full_page=True)
    # học sinh: tab Lớp của tôi, KHÔNG có hộp thư
    S = page(390); S.goto(base + '/#/class-login'); S.wait_for_selector('#c-code'); S.fill('#c-code', code); S.fill('#c-user', user); S.fill('#c-pin', pin); S.click('form:has(#c-code) button[type=submit]'); S.wait_for_selector('.topbar, .tabbar')
    S.goto(base + '/#/classes'); S.wait_for_selector('a.card:has-text("Lop 6A")'); S.click('a.card:has-text("Lop 6A")'); S.wait_for_selector('article:has-text("Nghỉ lễ")')
    assert S.locator('#th-t').count() == 0
    S.screenshot(path=os.path.join(out, 'hub_student.png'), full_page=True)
    S.goto(base + f'/#/t/class/{cid}/families'); S.wait_for_timeout(800); assert S.locator('#bc-b').count() == 0, 'học sinh không vào được hộp thư'
    ph = G.goto(base + '/#/notifications'); G.wait_for_selector('h1'); print('GUARDIAN notifications:', G.inner_text('main')[:200].replace('\n', ' | '))
    print('errs', errs); b.close()
