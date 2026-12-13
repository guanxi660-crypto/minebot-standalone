'use strict';
// 内存守护与连接退避核心算法契约 (对应 ISSUE: 无 --memory 时自愈失效 + 重连风暴)
const test = require('node:test');
const assert = require('node:assert');
const { memoryPercent, nextBackoff } = require('../mem-core.js');

const GiB = 1024 * 1024 * 1024;
const MiB = 1024 * 1024;

test('memoryPercent: 无 cgroup 限额(回退宿主机)时 6.16GiB 触发高水位 (相对 79.4% < 80, 绝对兜底生效)', () => {
    const hostTotal = 7.762 * GiB;   // 宿主机总内存 (无限额时 limit 回退到这里)
    const rss = 6.159 * GiB;         // 报告实测 RSS
    const rel = (rss / hostTotal) * 100;                  // ≈79.3%
    const pct = memoryPercent(rss, hostTotal, true);      // 取 max(rel, 绝对)
    assert.ok(rel < 80, '相对比例确实卡在 80% 以下');
    assert.ok(pct >= 80, `绝对量兜底后应 >=80%, 实际 ${pct.toFixed(1)}`);
});

test('memoryPercent: 2GiB 绝对量锚点正好 80% (仅兜底开启时)', () => {
    const pct = memoryPercent(2 * GiB, 100 * GiB, true);   // limit 很大, 相对可忽略
    assert.strictEqual(Math.round(pct), 80);
    // 兜底关闭时只看相对比例
    assert.ok(memoryPercent(2 * GiB, 100 * GiB, false) < 5);
});

test('memoryPercent: 有 cgroup 限额(absFallback=false) 时严格按限额算, 不误报', () => {
    const pct = memoryPercent(3.2 * GiB, 4 * GiB, false);
    assert.strictEqual(Math.round(pct), 80);
    const tight = memoryPercent(1 * GiB, 2 * GiB, false);
    assert.strictEqual(Math.round(tight), 50);
});

test('memoryPercent: 高 RSS 在低限额下可超 100%, 不封顶', () => {
    const pct = memoryPercent(5 * GiB, 4 * GiB, false);
    assert.ok(pct > 100, `应 >100%, 实际 ${pct}`);
});

test('memoryPercent: 0 / 负值 / 非数字 → 0', () => {
    assert.strictEqual(memoryPercent(0, 4 * GiB, true), 0);
    assert.strictEqual(memoryPercent(-1, 4 * GiB, true), 0);
    assert.strictEqual(memoryPercent(NaN, 4 * GiB, true), 0);
    assert.strictEqual(memoryPercent(undefined, 4 * GiB, true), 0);
});

test('nextBackoff: 指数序列 1s→2s→4s→8s, 首次用 init', () => {
    let cur = undefined;
    const delays = [];
    for (let i = 0; i < 4; i++) {
        const bk = nextBackoff(cur, 1000, 60000);
        delays.push(bk.delay);
        cur = bk.next;
    }
    assert.deepStrictEqual(delays, [1000, 2000, 4000, 8000]);
});

test('nextBackoff: 封顶 60s, 不再增长', () => {
    let cur = undefined;
    for (let i = 0; i < 10; i++) cur = nextBackoff(cur, 1000, 60000).next;
    assert.strictEqual(cur, 60000);
    const bk = nextBackoff(60000, 1000, 60000);
    assert.strictEqual(bk.delay, 60000);
    assert.strictEqual(bk.next, 60000);
});

test('nextBackoff: 0 / 负 / NaN 视为首次, 返回 init', () => {
    for (const v of [0, -5, NaN, undefined]) {
        assert.strictEqual(nextBackoff(v, 1000, 60000).delay, 1000);
    }
});
