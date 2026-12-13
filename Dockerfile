# MineBot dev — Linux VPS 纯挂机面板
FROM node:22-alpine

WORKDIR /app

# tini 作为 PID 1 回收子进程, 杜绝 healthcheck wget 变成僵尸堆积
RUN apk add --no-cache tini

# 先拷依赖清单利用层缓存, 再装生产依赖
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# 拷贝应用代码 (public 整目录为前端多文件结构; mem-core 为内存/退避纯算法模块)
COPY index.js mem-core.js ./
COPY public ./public

# 非 root 运行
RUN addgroup -S app && adduser -S app -G app \
    && chown -R app:app /app
USER app

ENV PORT=4681 \
    NODE_ENV=production

EXPOSE 4681

# 健康检查走 node 探活, 去掉 wget 依赖 (配合 tini 无僵尸)
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD node -e "require('http').get('http://127.0.0.1:'+(process.env.PORT||4681)+'/',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"

# tini -- 让 node 以子进程运行, SIGTERM 正确转发并回收孤儿进程
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "index.js"]
