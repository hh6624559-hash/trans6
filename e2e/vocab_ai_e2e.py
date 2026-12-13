"""E2E: giáo viên nhập từ vựng → bật AI → chọn bộ từ → AI (giả) ra nháp → xem trong ngân hàng câu hỏi. Chạy: python3 e2e/vocab_ai_e2e.py <base_url>"""
import sys
from playwright.sync_api import sync_playwright
base = sys.argv[1]
TEXT = "Từ\tLoại từ\tNghĩa\tVí dụ\nzorblax\tn\tcon vật tưởng tượng\tA zorblax sings.\nquimble\tv\tlảo đảo\t\nflarn\tn\ttiếng ồn lạ\t\ngrunk\tadj\tnặng nề\t"
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1280, 'height': 900}, locale='vi-VN')
    errs = []; pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and '401' not in m.text else None)
    pg.goto(base + '/#/register'); pg.wait_for_timeout(700)
    pg.select_option('#r-role', 'teacher'); pg.fill('#r-name', 'Co Lan'); pg.fill('#r-email', 'lan@example.com'); pg.fill('#r-pw', 'Correct-Horse-9'); pg.fill('#r-birth', '2001-07'); pg.check('#r-terms')
    pg.click('button[type=submit]'); pg.wait_for_timeout(1500)
    pg.goto(base + '/#/t/vocab'); pg.wait_for_selector('#vi-text')
    pg.fill('#vi-name', 'Unit 1'); pg.fill('#vi-text', TEXT)
    pg.click('text=Xem trước'); pg.wait_for_selector('text=Đọc được 4 từ hợp lệ')
    pg.click('text=Nhập vào kho từ'); pg.wait_for_selector('text=Hãy tích xác nhận')
    pg.check('#vi-att'); pg.click('text=Nhập vào kho từ'); pg.wait_for_selector('td:has-text("Unit 1")')
    print('IMPORT OK')
    pg.click('text=AI ra đề'); pg.wait_for_selector('#ai-on')
    print('AI page:', pg.inner_text('main')[:160].replace('\n', ' | '))
    pg.check('#ai-on'); pg.wait_for_timeout(800)
    pg.wait_for_selector('#ai-list'); pg.select_option('#ai-list', index=1); pg.wait_for_selector('#ai-find'); pg.wait_for_timeout(600)
    pg.fill('#ai-find', 'zor'); pg.wait_for_timeout(200); assert pg.locator('.wordbox input[type=checkbox]').count() == 1
    pg.fill('#ai-find', ''); pg.click('text=Chọn tất cả'); print('SEL:', pg.inner_text('[role=status]'))
    pg.fill('#ai-pw', '2'); pg.select_option('#ai-lv', 'B1'); pg.select_option('#ai-df', 'hard'); pg.fill('#ai-rq', 'chủ đề công sở')
    pg.click('button:has-text("Tạo nháp")'); pg.wait_for_selector('text=Đã phủ đủ', timeout=30000)
    print('COVER:', pg.inner_text('text=Đã phủ đủ'))
    pg.screenshot(path='/tmp/vocab_panel.png', full_page=True)
    pg.click('text=Xem và duyệt các nháp'); pg.wait_for_selector('tbody tr'); pg.wait_for_timeout(600)
    n = pg.locator('tbody tr').count(); print('ROWS:', n); assert n >= 8, n
    # tích chọn + xóa hàng loạt
    pg.click('[aria-label="Chọn cả trang"], thead input[type=checkbox]'); pg.wait_for_timeout(200)
    pg.once('dialog', lambda d: d.accept())
    pg.click('button.danger'); 
    try: pg.click('.modal button.danger, dialog button.danger, [role=dialog] button.danger', timeout=3000)
    except Exception: pass
    pg.wait_for_timeout(1500); left = pg.locator('tbody tr').count(); print('ROWS AFTER DELETE:', left); assert left < n
    pg.screenshot(path='/tmp/qbank_after.png')
    print('errs', errs); b.close()
