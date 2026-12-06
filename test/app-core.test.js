'use strict';
// 功能索引：HTML 安全、機器人視圖、輸入驗證、記憶體格式、暗色主題契約。
const test = require('node:test');
const assert = require('node:assert');
const A = require('../public/app-core.js');

test('esc: 轉義 HTML 危險字符', () => {
    assert.strictEqual(A.esc('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
    assert.strictEqual(A.esc('a"b&c'), 'a&quot;b&amp;c');
});

test('vmBot: note 優先為顯示名，無 note 用 username', () => {
    const b1 = { username: 'Steve', note: '挖礦機', settings: {} };
    const b2 = { username: 'Alex', settings: {} };
    assert.strictEqual(A.vmBot(b1).name, '挖礦機');
    assert.strictEqual(A.vmBot(b2).name, 'Alex');
});

test('vmBot: status 在线 → online=true，其他 false', () => {
    assert.strictEqual(A.vmBot({ status: '在线', settings: {} }).online, true);
    assert.strictEqual(A.vmBot({ status: '离线', settings: {} }).online, false);
    assert.strictEqual(A.vmBot({ status: '连接中', settings: {} }).online, false);
});

test('vmBot: 統計開啟的行為模式（ai/walk/chat/mine）', () => {
    const b = { status: '在线', settings: { ai: true, walk: false, chat: true, mine: true } };
    const vm = A.vmBot(b);
    assert.strictEqual(vm.modes, 3);
    assert.deepStrictEqual(vm.modesList, ['ai', 'chat', 'mine']);
});

test('logLine: msg 轉義 + color 白名單', () => {
    const l = A.logLine({ time: '12:00', msg: '<b>hi</b>', color: 'text-emerald-400' });
    assert.strictEqual(l.html, '&lt;b&gt;hi&lt;/b&gt;');
    assert.strictEqual(l.cls, 'text-emerald-400');
});

test('logLine: 非白名單 color → 安全 fallback', () => {
    const l = A.logLine({ time: '12:00', msg: 'x', color: 'p-2 absolute inset-0' });
    assert.strictEqual(l.cls, 'text-gray-500');
});

test('validatePto: url 須 http 開頭，key/id 必填', () => {
    const r = A.validatePto({ url: 'ftp://x', key: '', id: '', defaultDir: '' });
    assert.strictEqual(r.ok, false);
    assert.ok(r.errors.url && r.errors.key && r.errors.id);
    const ok = A.validatePto({ url: 'https://p.example.com', key: 'ptlc_k', id: 'abc', defaultDir: '/home/container' });
    assert.strictEqual(ok.ok, true);
});

test('validateNewBot: host 必填、username 1-16 字', () => {
    assert.strictEqual(A.validateNewBot({ host: '', username: '' }).ok, false);
    assert.strictEqual(A.validateNewBot({ host: '127.0.0.1', username: 'a'.repeat(17) }).ok, false);
    assert.strictEqual(A.validateNewBot({ host: '127.0.0.1', username: 'Bot1' }).ok, true);
});

test('validateNewBot: 備註可選, 留空預設玩家名稱 (note 空字串放行, >30 字擋下)', () => {
    const r = A.validateNewBot({ host: '127.0.0.1', username: 'Bot1', note: '' });
    assert.strictEqual(r.ok, true);
    assert.strictEqual(r.value.note, '');
    const withNote = A.validateNewBot({ host: '127.0.0.1', username: 'Bot1', note: '  礦機一號  ' });
    assert.strictEqual(withNote.ok, true);
    assert.strictEqual(withNote.value.note, '礦機一號');
    assert.strictEqual(A.validateNewBot({ host: '127.0.0.1', username: 'Bot1', note: 'n'.repeat(31) }).ok, false);
});

test('validateTimer: min/hour 換算為分鐘，0-10080 邊界', () => {
    assert.deepStrictEqual(A.validateTimer('30', 'min'), { ok: true, value: 30 });
    assert.deepStrictEqual(A.validateTimer('2', 'hour'), { ok: true, value: 120 });
    assert.strictEqual(A.validateTimer('0', 'min').ok, false);
    assert.strictEqual(A.validateTimer('abc', 'min').ok, false);
    assert.strictEqual(A.validateTimer('10081', 'min').ok, false);
    assert.strictEqual(A.validateTimer('168', 'hour').ok, true); // 恰為 10080 分鐘上限
    assert.strictEqual(A.validateTimer('169', 'hour').ok, false);
    assert.strictEqual(A.validateTimer('167', 'hour').ok, true);
});

test('timerDraft: 由已存排程還原表單，不再固定 30 分鐘', () => {
    // 之前重新整理/重連後表單永遠顯示 30 分鐘, 被當成「恢復預設」
    assert.deepStrictEqual(A.timerDraft(45), { value: 45, unit: 'min' });
    assert.deepStrictEqual(A.timerDraft(120), { value: 2, unit: 'hour' });
    assert.deepStrictEqual(A.timerDraft(10080), { value: 168, unit: 'hour' });
    assert.deepStrictEqual(A.timerDraft(0), { value: 30, unit: 'min' });   // 未設定才回預設
    assert.deepStrictEqual(A.timerDraft(null), { value: 30, unit: 'min' });
});

test('fmtMem: percent 字串轉數字 + 條色階 + cpu 透傳', () => {
    assert.strictEqual(A.fmtMem({ used: '1024', total: '4096', percent: '25' }).percentNum, 25);
    assert.strictEqual(A.fmtMem({ percent: '65' }).barCls, 'bg-emerald-500');
    assert.strictEqual(A.fmtMem({ percent: '80' }).barCls, 'bg-amber-500');
    assert.strictEqual(A.fmtMem({ percent: '95' }).barCls, 'bg-red-500');
    assert.strictEqual(A.fmtMem({ used: '1024', total: '4096', percent: '25', cpu: '3.2' }).cpuNum, '3.2');
    assert.strictEqual(A.fmtMem({ used: '1024', total: '4096', percent: '25' }).cpuNum, '0.0'); // 舊後端無 cpu 欄位
});

test('fmtMem: disk 透傳（缺省為 null + 色階 + 掛載點）', () => {
    const withDisk = A.fmtMem({ percent: '10', disk: { percent: '42.6', usedGb: '8.0', totalGb: '20.0', mount: '/' } });
    assert.strictEqual(withDisk.diskPercentNum, 43);
    assert.strictEqual(withDisk.diskBarCls, 'bg-emerald-500');
    assert.strictEqual(withDisk.diskUsedGb, '8.0');
    assert.strictEqual(withDisk.diskTotalGb, '20.0');
    assert.strictEqual(withDisk.diskMount, '/');
    assert.strictEqual(A.fmtMem({ disk: { percent: '80' } }).diskBarCls, 'bg-amber-500');
    assert.strictEqual(A.fmtMem({ disk: { percent: '95' } }).diskBarCls, 'bg-red-500');
    const noDisk = A.fmtMem({ percent: '10' }); // 舊後端無 disk 欄位
    assert.strictEqual(noDisk.diskPercentNum, null);
    assert.strictEqual(noDisk.diskUsedGb, '');
    assert.strictEqual(noDisk.diskMount, '');
});

test('fmtMem: CPU 百分比 + 1G/2G 已用/總量', () => {
    const v = A.fmtMem({ cpu: '0.5', used: '1024', total: '2048', disk: { used: '2048', total: '10240' } });
    assert.strictEqual(v.cpuText, '0.5%');
    assert.strictEqual(v.memText, '1G/2G');
    assert.strictEqual(v.diskText, '2G/10G');
    // 位元組欄位優先於 MB 欄位（避免二次四捨五入）
    const b = A.fmtMem({ usedBytes: 429496730, totalBytes: 17179869184, disk: { usedBytes: 833223655, totalBytes: 53687091200 } });
    assert.strictEqual(b.memText, '0.4G/16G');
    assert.strictEqual(b.diskText, '0.8G/50G');
    assert.strictEqual(A.fmtMem({}).diskText, ''); // 舊後端無 disk → 前端顯示尚未取得
});

test('console.css: 保留預設暗色，亮色使用獨立主題變數', () => {
    const h = require('fs').readFileSync(require('path').join(__dirname, '../public/console.css'), 'utf8');
    assert.ok(h.includes('color-scheme:dark'), '應宣告 color-scheme:dark');
    assert.ok(h.includes('--bg:#0b0d11'), '暗底變數');
    assert.ok(h.includes('--ink:#e9edf0'), '亮字變數');
    assert.match(h, /:root\[data-theme="light"\]\s*\{[^}]*color-scheme:light/s, '亮色需明確選取才能啟用');
    assert.match(h, /:root\[data-theme="light"\]\s*\{[^}]*--bg:#e9edf1/s, '亮色背景獨立');
});

test('console.css: 液態玻璃面板帶模糊折射、鏡面邊與不透明退回', () => {
    const h = require('fs').readFileSync(require('path').join(__dirname, '../public/console.css'), 'utf8');
    assert.match(h, /backdrop-filter:var\(--glass-blur\)/, '面板需套用玻璃模糊');
    assert.match(h, /\.bot-card::after[^{]*\{[^}]*mask-composite:exclude/s, '玻璃邊緣用遮罩描邊');
    assert.match(h, /@supports not \(\(backdrop-filter/, '不支援時需退回不透明表面');
});
