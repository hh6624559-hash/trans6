-- Nâng mặc định ×10: 200 triệu token/tháng, 30000 lượt/ngày (chỉ đổi những tổ chức còn ở mức mặc định cũ).
UPDATE ai_settings SET monthly_token_budget = 200000000 WHERE monthly_token_budget <= 20000000;
UPDATE ai_settings SET user_daily_calls = 30000 WHERE user_daily_calls <= 3000;
