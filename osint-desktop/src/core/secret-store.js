'use strict';

// 敏感凭据落盘加密（AES-256-GCM）。
// 本机生成一次随机主密钥，存于 userData/.secret-key（文件权限仅本机用户可读）。
// 加密后的密文以 `enc:v1:<iv>:<tag>:<b64data>` 形式写入配置，避免 Cookie / Token /
// apiHash / sessionString 等以明文散落在 JSON 中。
// 注意：这是本地静态加密，不等于系统凭据库；高敏场景后续可对接 Windows 凭据管理器。

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const USER_DIR = path.join(__dirname, '..', '..', '.userdata');
const KEY_FILE = path.join(USER_DIR, '.secret-key');

function loadOrCreateKey() {
  try {
    fs.mkdirSync(USER_DIR, { recursive: true });
    if (fs.existsSync(KEY_FILE)) {
      const k = fs.readFileSync(KEY_FILE);
      if (k.length === 32) return k;
    }
    const key = crypto.randomBytes(32);
    fs.writeFileSync(KEY_FILE, key, { mode: 0o600 });
    return key;
  } catch (e) {
    // 密钥文件不可写时退化为内存随机密钥（本次进程有效，不落盘加密）
    return crypto.randomBytes(32);
  }
}

const KEY = loadOrCreateKey();

function seal(plain) {
  if (plain == null || plain === '') return plain;
  if (typeof plain !== 'string') plain = String(plain);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return 'enc:v1:' + iv.toString('base64') + ':' + tag.toString('base64') + ':' + enc.toString('base64');
}

function open(blob) {
  if (blob == null) return blob;
  if (typeof blob !== 'string' || !blob.startsWith('enc:v1:')) return blob;
  const parts = blob.split(':');
  if (parts.length !== 5) return blob;
  try {
    const iv = Buffer.from(parts[2], 'base64');
    const tag = Buffer.from(parts[3], 'base64');
    const data = Buffer.from(parts[4], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch (e) {
    return '';
  }
}

// 识别需要加密的敏感字段名
const SENSITIVE_KEYS = new Set([
  'cookie', 'authorization', 'token', 'apihash', 'sessionstring',
  'staticcookie', 'statictoken', 'password', 'proxy',
]);

function isSensitiveKey(k) {
  return SENSITIVE_KEYS.has(String(k).toLowerCase());
}

// 递归加密对象内敏感字段（返回新对象，不改原对象）
function sealDeep(obj) {
  if (Array.isArray(obj)) return obj.map(sealDeep);
  if (obj && typeof obj === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(obj)) out[k] = isSensitiveKey(k) ? seal(v) : sealDeep(v);
    return out;
  }
  return obj;
}

// 递归解密对象内敏感字段（就地返回新对象）
function openDeep(obj) {
  if (Array.isArray(obj)) return obj.map(openDeep);
  if (obj && typeof obj === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(obj)) out[k] = isSensitiveKey(k) ? open(v) : openDeep(v);
    return out;
  }
  return obj;
}

module.exports = { seal, open, sealDeep, openDeep, isSensitiveKey };
