const Database = require('better-sqlite3');
const path = require('path');

const db = new Database(path.join(__dirname, 'currency.db'));

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    balance INTEGER DEFAULT 0,
    PRIMARY KEY (guild_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );

  CREATE TABLE IF NOT EXISTS vending_machines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    guild_id TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS vc_courses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    machine_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    price INTEGER NOT NULL,
    max_users INTEGER NOT NULL,
    time_limit INTEGER NOT NULL,
    category_id TEXT NOT NULL,
    FOREIGN KEY (machine_id) REFERENCES vending_machines(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS auto_reward_categories (
    guild_id TEXT NOT NULL,
    category_id TEXT NOT NULL,
    reward_per_minute INTEGER NOT NULL,
    PRIMARY KEY (guild_id, category_id)
  );

  CREATE TABLE IF NOT EXISTS auto_reward_channels (
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    reward_per_minute INTEGER NOT NULL,
    PRIMARY KEY (guild_id, channel_id)
  );

  CREATE TABLE IF NOT EXISTS role_deductions (
    guild_id TEXT NOT NULL,
    role_id TEXT NOT NULL,
    amount INTEGER NOT NULL,
    PRIMARY KEY (guild_id, role_id)
  );

  CREATE TABLE IF NOT EXISTS role_deduction_tracking (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role_id TEXT NOT NULL,
    next_deduction INTEGER NOT NULL,
    PRIMARY KEY (guild_id, user_id, role_id)
  );

  CREATE TABLE IF NOT EXISTS active_vcs (
    channel_id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    guild_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    delete_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS vending_panels (
    message_id TEXT PRIMARY KEY,
    machine_id INTEGER NOT NULL,
    channel_id TEXT NOT NULL,
    guild_id TEXT NOT NULL,
    title TEXT,
    description TEXT,
    FOREIGN KEY (machine_id) REFERENCES vending_machines(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_users_balance ON users(guild_id, balance DESC);
  CREATE INDEX IF NOT EXISTS idx_role_deduction_tracking_next ON role_deduction_tracking(next_deduction);
`);

try {
  db.exec(`
    ALTER TABLE vending_panels ADD COLUMN title TEXT;
  `);
} catch (e) {
}

try {
  db.exec(`
    ALTER TABLE vending_panels ADD COLUMN description TEXT;
  `);
} catch (e) {
}

function getSetting(key, defaultValue = null) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : defaultValue;
}

function setSetting(key, value) {
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, value);
}

function getBalance(guildId, userId) {
  const row = db.prepare('SELECT balance FROM users WHERE guild_id = ? AND user_id = ?').get(guildId, userId);
  return row ? row.balance : 0;
}

function setBalance(guildId, userId, amount) {
  db.prepare('INSERT OR REPLACE INTO users (guild_id, user_id, balance) VALUES (?, ?, ?)').run(guildId, userId, amount);
}

function addBalance(guildId, userId, amount) {
  const current = getBalance(guildId, userId);
  setBalance(guildId, userId, current + amount);
}

function subtractBalance(guildId, userId, amount) {
  const current = getBalance(guildId, userId);
  const newBalance = Math.max(0, current - amount);
  setBalance(guildId, userId, newBalance);
  return current >= amount;
}

function getAllBalances(guildId) {
  return db.prepare('SELECT user_id, balance FROM users WHERE guild_id = ? ORDER BY balance DESC').all(guildId);
}

function createVendingMachine(name, guildId) {
  const result = db.prepare('INSERT INTO vending_machines (name, guild_id) VALUES (?, ?)').run(name, guildId);
  return result.lastInsertRowid;
}

function getVendingMachines(guildId) {
  return db.prepare('SELECT * FROM vending_machines WHERE guild_id = ?').all(guildId);
}

function addCourse(machineId, title, price, maxUsers, timeLimit, categoryId) {
  const result = db.prepare(
    'INSERT INTO vc_courses (machine_id, title, price, max_users, time_limit, category_id) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(machineId, title, price, maxUsers, timeLimit, categoryId);
  return result.lastInsertRowid;
}

function getCoursesByMachine(machineId) {
  return db.prepare('SELECT * FROM vc_courses WHERE machine_id = ?').all(machineId);
}

function getCourse(courseId) {
  return db.prepare('SELECT * FROM vc_courses WHERE id = ?').get(courseId);
}

function setAutoRewardCategory(guildId, categoryId, rewardPerMinute) {
  db.prepare('INSERT OR REPLACE INTO auto_reward_categories (guild_id, category_id, reward_per_minute) VALUES (?, ?, ?)').run(guildId, categoryId, rewardPerMinute);
}

function getAutoRewardCategories(guildId) {
  return db.prepare('SELECT * FROM auto_reward_categories WHERE guild_id = ?').all(guildId);
}

function setAutoRewardChannel(guildId, channelId, rewardPerMinute) {
  db.prepare('INSERT OR REPLACE INTO auto_reward_channels (guild_id, channel_id, reward_per_minute) VALUES (?, ?, ?)').run(guildId, channelId, rewardPerMinute);
}

function getAutoRewardChannels(guildId) {
  return db.prepare('SELECT * FROM auto_reward_channels WHERE guild_id = ?').all(guildId);
}

function removeAutoRewardChannel(guildId, channelId) {
  db.prepare('DELETE FROM auto_reward_channels WHERE guild_id = ? AND channel_id = ?').run(guildId, channelId);
}

function setRoleDeduction(guildId, roleId, amount) {
  db.prepare('INSERT OR REPLACE INTO role_deductions (guild_id, role_id, amount) VALUES (?, ?, ?)').run(guildId, roleId, amount);
}

function getRoleDeductions(guildId) {
  return db.prepare('SELECT * FROM role_deductions WHERE guild_id = ?').all(guildId);
}

function setDeductionTracking(guildId, userId, roleId, nextDeduction) {
  db.prepare('INSERT OR REPLACE INTO role_deduction_tracking (guild_id, user_id, role_id, next_deduction) VALUES (?, ?, ?, ?)').run(guildId, userId, roleId, nextDeduction);
}

function getDeductionTracking(guildId, userId, roleId) {
  return db.prepare('SELECT * FROM role_deduction_tracking WHERE guild_id = ? AND user_id = ? AND role_id = ?').get(guildId, userId, roleId);
}

function removeDeductionTracking(guildId, userId, roleId) {
  db.prepare('DELETE FROM role_deduction_tracking WHERE guild_id = ? AND user_id = ? AND role_id = ?').run(guildId, userId, roleId);
}

function getDueDeductions(currentTime) {
  return db.prepare('SELECT * FROM role_deduction_tracking WHERE next_deduction <= ?').all(currentTime);
}

function addActiveVC(channelId, ownerId, guildId, createdAt, deleteAt) {
  db.prepare('INSERT INTO active_vcs (channel_id, owner_id, guild_id, created_at, delete_at) VALUES (?, ?, ?, ?, ?)').run(channelId, ownerId, guildId, createdAt, deleteAt);
}

function getActiveVC(channelId) {
  return db.prepare('SELECT * FROM active_vcs WHERE channel_id = ?').get(channelId);
}

function removeActiveVC(channelId) {
  db.prepare('DELETE FROM active_vcs WHERE channel_id = ?').run(channelId);
}

function getExpiredVCs(currentTime) {
  return db.prepare('SELECT * FROM active_vcs WHERE delete_at <= ?').all(currentTime);
}

function addVendingPanel(messageId, machineId, channelId, guildId, title = null, description = null) {
  db.prepare('INSERT INTO vending_panels (message_id, machine_id, channel_id, guild_id, title, description) VALUES (?, ?, ?, ?, ?, ?)').run(messageId, machineId, channelId, guildId, title, description);
}

function getVendingPanel(messageId) {
  return db.prepare('SELECT * FROM vending_panels WHERE message_id = ?').get(messageId);
}

module.exports = {
  db,
  getSetting,
  setSetting,
  getBalance,
  setBalance,
  addBalance,
  subtractBalance,
  getAllBalances,
  createVendingMachine,
  getVendingMachines,
  addCourse,
  getCoursesByMachine,
  getCourse,
  setAutoRewardCategory,
  getAutoRewardCategories,
  setAutoRewardChannel,
  getAutoRewardChannels,
  removeAutoRewardChannel,
  setRoleDeduction,
  getRoleDeductions,
  setDeductionTracking,
  getDeductionTracking,
  removeDeductionTracking,
  getDueDeductions,
  addActiveVC,
  getActiveVC,
  removeActiveVC,
  getExpiredVCs,
  addVendingPanel,
  getVendingPanel
};
