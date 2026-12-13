'use strict';
/**
 * mem-core —— 内存守护与连接退避的纯算法 (可单测, 无副作用)
 *
 * 抽出这两个函数的目的:
 *   1. 内存百分比必须同时考虑 cgroup 限额与绝对量兜底, 否则无 --memory 的容器
 *      RSS 涨到几 GiB 仍可能算成 79%, 卡在 80% 高水位线下永不触发自愈。
 *   2. 连接失败退避必须指数增长并封顶, 打散 ECONNRESET 风暴。
 */

const DEFAULT_ABS_LIMIT = 2048 * 1024 * 1024; // 2 GiB 绝对兜底基线
const DEFAULT_ANCHOR = 80;                     // 绝对基线对应的百分比锚点

/**
 * 计算内存占用百分比 (0~N, 可 >100)。
 *
 * 关键: 绝对量兜底【只在无有效 cgroup 限额时启用】。
 *   - 有 cgroup 限额: 直接用相对比例 used/limit。若此时仍套绝对兜底,
 *     4GiB 限额用到 3.2GiB(正好 80%) 会被 2GiB 基线误算成 128%, 造成误报。
 *   - 无限额(回退宿主机总内存): 相对比例被宿主机大内存稀释, 用
 *     max(相对, 绝对折算) 兜底, 保证 RSS 涨到几 GiB 时仍能触发自愈。
 *
 * @param {number} usedBytes 进程 RSS (字节, 已含堆外)
 * @param {number} limitBytes 内存限额 (字节)
 * @param {boolean} [absFallback=false] 是否启用绝对量兜底 (limit 来自 os.totalmem 时为 true)
 * @param {number} [absLimitBytes=2GiB] 绝对量兜底基线
 * @param {number} [anchorPercent=80] 绝对基线对应的锚点百分比
 * @returns {number} 百分比 (未四舍五入)
 */
function memoryPercent(usedBytes, limitBytes, absFallback, absLimitBytes, anchorPercent) {
    if (!Number.isFinite(usedBytes) || usedBytes <= 0) return 0;
    const relative = limitBytes > 0 ? (usedBytes / limitBytes) * 100 : 0;
    if (!absFallback) return relative;
    const absLimit = absLimitBytes || DEFAULT_ABS_LIMIT;
    const anchor = anchorPercent == null ? DEFAULT_ANCHOR : anchorPercent;
    return Math.max(relative, (usedBytes / absLimit) * anchor);
}

/**
 * 指数退避: 返回本次应等待的毫秒数, 并给出下一次的退避值。
 * 1s → 2s → 4s → … → 封顶
 * @param {number} current 当前退避值 (ms); 传 0/undefined 视为首次, 用 init
 * @param {number} [init=1000] 首次退避 (ms)
 * @param {number} [max=60000] 上限 (ms)
 * @returns {{delay:number, next:number}}
 */
function nextBackoff(current, init, max) {
    const first = init || 1000;
    const cap = max || 60000;
    const delay = Number.isFinite(current) && current > 0 ? current : first;
    const next = Math.min(delay * 2, cap);
    return { delay, next };
}

module.exports = { memoryPercent, nextBackoff, DEFAULT_ABS_LIMIT, DEFAULT_ANCHOR };
