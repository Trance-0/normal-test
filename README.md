# 「正常人」测试

我们常说想认识几个正常人。真把条件一条条列出来，才发现能同时做到这些，已经很了不起了。

## 本地使用

安装 Node.js 22 或更高版本，运行 `npm ci` 和 `npm run dev -- --hostname 127.0.0.1 --port 3211`。没有数据库也能答题、看报告和做概率实验。加密保存与统计需在本机的 `.env.local` 填写 `DATABASE_URL`，变量示例见 `.env.example`。首次访问会创建 PostgreSQL 的 `normal_v1` schema。

- `/` 提供选择、简答、现场题、报告与概率实验。
- `/source` 展示随版本构建的源码，文件逐一列出，禁止读取任意路径。
- `/writing` 是第一题的十份文案草稿。问卷采用第 10 版。星标、Fork 取自 GitHub 仓库，最近更新时间取自相应技能文件，截至 2026-12-30 UTC。这里只参考写法，未安装第三方技能。

## 部署

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FTrance-0%2Fnormal-test%2Ftree%2Fpreview&env=CRON_SECRET&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%2C%22allowConnectExistingProduct%22%3Atrue%7D%5D)

[在 GitHub 上查看源码](https://github.com/Trance-0/normal-test)。已有项目可以直接在 Vercel 中连接 Neon，核对所在环境的 `DATABASE_URL`，另配随机 `CRON_SECRET`。不要把数据库连接或密钥放进公开变量。正式部署每天在 UTC 05 时运行一次清理，具体分钟由 Vercel 调度。预览环境不依靠定时任务，读取时检查有效期，新写入时清理旧记录。

主站开发模式在 `/utils/normal_test` 内嵌 3211。正式站的 `NEXT_PUBLIC_NORMAL_TEST_URL` 应配置为访客可以打开的 HTTPS 地址。站点允许 index.trance-0.com 嵌入。在不同站点或浏览器中使用时，本机存储可能分开，建议先备份密钥。

## 统计口径

共 18 题，最后的回顾题只记入私人报告。其余 17 项逐题统计。一个人可以完全跳过保存与统计。简答由答题者自行核对，不对文字做自动判断。每道题下的论文提供相关背景，原题没有经过心理量表验证。另见 `lib/references.mjs` 中各个调查的口径。

每项满 50 份有效回答后使用本站比例。17 项都有有效回答的答卷达到 50 份后，另算全部符合的比例。未知项既不计入单项的分母，也不计入完整答卷。独立模型按选中的比例逐项相乘。问卷来自自愿参与者，抽样和题目之间的关联都可能影响结果。站点无法核验一人一票。

## 数据与空间

每份答卷使用独立随机密钥，在浏览器用 AES-GCM 加密。数据库保存访问凭证的摘要、密文与时间。打开和删除均需凭证。自愿贡献只发送题号与 0、1 或 null，另带随机浏览器标记。服务端用标记摘要去重 30 天，长期只保留累计计数。题目或判断标准发生实质变化时应升级统计版本。

单份密文上限 16 KiB。隔离 PostgreSQL 15 的满载实测约 17,392 字节一份，15,000 份约占 261 MB（含索引和 TOAST）。按 [Neon 免费计划](https://neon.com/pricing) 每项目 1 GB 的标称容量，纯按此平均值约 57,500 份。这里把上限留在 15,000 份，给索引增长、清理滞后、临时标记、分支和其他表留出空间。实际容量看数据库控制台，还受计算及网络用量影响。答卷满 30 天即不能读取，超过条数时先清理最老的一份。若调整上限，需要同步修改协议和数据库校验。

## 验证

运行 `npm test`、`npm run build` 与 `npm audit --omit=dev`。已装 Docker 并备有 postgres:15 镜像时，可在 PowerShell 运行 `$env:RUN_PG_TESTS='1'; npm test`。集成测试只访问为当次测试创建的临时数据库，不给线上统计添加样本。
