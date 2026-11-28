-- 建立資料表：pnpm worker:schema
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  -- JSON 陣列：時間軸裡對不到角色的名字
  names TEXT NOT NULL,
  -- JSON 陣列：使用者手動選的角色 ID
  units TEXT NOT NULL,
  -- 網站版本（commit 短碼）
  version TEXT,
  -- 用來限制同一個人一天送幾次：IP 加日期的雜湊，每天都不一樣，查不回 IP
  client TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS reports_client ON reports (client, created_at);
