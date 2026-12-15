# 12 · Git 版本控制与 GitHub Actions CI/CD 自动化流水线

> 返回主教程：[TUTORIAL.md](../../../TUTORIAL.md)

---

## 一、一句话大白话理解

- **Git**：代码的**时光机**。每次改完一个功能就存一个档（`git commit`），写坏了随时回退，还能同步到云端 GitHub 备份与协作。
- **CI（Continuous Integration，持续集成）**：你每次把代码推送到 GitHub（`git push`），GitHub 会自动借给你一台干净的 Ubuntu 电脑，**自动帮你装依赖、跑数据库迁移、跑单元测试、跑 30 条 Agent Eval**。全部通过亮绿灯（`success`），有任何报错立刻亮红灯拦住，防止坏代码上线！

---

## 二、VelaFit 的 CI 自动化流程

```mermaid
flowchart LR
    Push["开发者 git push origin main"] --> GA["GitHub Actions 自动触发\n(ubuntu-latest + Python 3.12)"]
    GA --> S1["1. pip install 依赖缓存"]
    S1 --> S2["2. alembic upgrade head\n验证建表迁移无语法错误"]
    S2 --> S3["3. pytest 6 项核心测试\nJWT / 微信 / 短信 / 限流 / 隔离"]
    S3 --> S4["4. 30 条 Agent Eval 评测\n验证工具路由与零幻觉"]
    S4 --> Green["✅ 17 秒全绿通过"]
```

---

## 三、在 VelaFit 项目里长什么样？

1. **CI 配置文件**：`.github/workflows/ci-backend.yml`（同时存在于 `velafit-health` 和 `velafit-server` 两个仓库）。
2. **规范化的 Commit 风格**：
   - `feat(scope): 新功能`
   - `fix(scope): 修 Bug`
   - `perf(scope): 性能优化`
   - `docs(scope): 文档更新`
   - 例如：`perf(app-cdn): 路由懒加载分包、首页 AI 入口、SSE 停止重试与 GCS 动作素材 CDN`——面试官点开你的 GitHub Commit 历史，一眼就能看出你具备规范团队工程素养。

---

## 四、面试常问 & 自测题

1. **为什么 CI 一定要在干净的 Ubuntu 容器里跑，不能只靠自己电脑跑通？**
   - 答：本地电脑往往有残留的环境变量、旧 SQLite 文件或全局装过的包（"Works on my machine" 陷阱）；CI 每次都在全新隔离环境里从零安装并跑迁移+测试，才能 100% 保证可复现性。

🎉 恭喜！你已经看完了全部 12 个核心概念！现在返回主教程 [TUTORIAL.md](../../../TUTORIAL.md) 按章节动手实操一遍吧！
