# orthel-bench

[English](README.md) · [Layout Atlas 在线图册](https://sigma-2026.github.io/orthel-bench/) · [拖动实验台](https://sigma-2026.github.io/orthel-bench/drag/) · [MIT 许可证](LICENSE) · [布局引擎](https://github.com/sigma-2026/orthel)

这是 orthel 的独立验证仓库。它检查实际输出的折线、用同一批图对比版本、在真实 React Flow 中拖动节点。它供开发和回归验证使用，不需要部署进业务，也不进入引擎安装包。

[![沙漏 DAG：orthel 与 elkjs 的同尺度绘图](docs/gallery.svg)](https://sigma-2026.github.io/orthel-bench/)

图册首页直接展示沙漏 DAG，两款引擎的布局按同一比例绘制。对照图下方是一排来自实际布局的缩略图：用鼠标滚轮或手指横滑浏览，点选才切换主图。要找特定例子，打开[全部 75 个案例](https://sigma-2026.github.io/orthel-bench/#catalog)，可按名称或 ID 搜索，也可从[固定端口](https://sigma-2026.github.io/orthel-bench/#family=fixed-ports)等 11 个分类进入。筛选后可以在该组内翻页，返回目录时保留原位置。

本地报告 `reports/gallery.html` 自带所有绘图，可离线打开。展开单例详情看告警，运行摘要和 `reports/summary.md` 提供整批指标。用 `pnpm build:site` 生成的 `dist/site/` 可由静态服务器托管，只发布新生成的合成案例和拖动实验台，不会复制本地回放报告。

## 从空目录复测

准备 Node 22、pnpm 8.15.3、rustup 和 Binaryen 134。两个仓库必须放在同一父目录；Rust 依赖与 TypeScript 类型路径使用这个目录结构。不要直接对另一个仓库的最新 main 复测旧结果。

```sh
git clone https://github.com/sigma-2026/orthel-bench.git
git clone https://github.com/sigma-2026/orthel.git
git -C orthel checkout --detach "$(cat orthel-bench/ORTHEL_REVISION)"
(cd orthel && pnpm install --frozen-lockfile && pnpm build)
cd orthel-bench
pnpm install --frozen-lockfile
pnpm verify:all
pnpm bench:dag --bends --check --json reports/bends.json --svg reports/bends.svg
```

逐图看 `reports/gallery.html`，汇总看 `reports/summary.md`。完整主流程包含原生属性检查、WASM 内存压力、自动测试、六个自编回放样例与视觉图册导出，无需模型密钥。

| 要解决的问题 | 命令 | 判断依据 |
|---|---|---|
| 输出是否合法？ | `pnpm verify:all` | 先看失败样例 ID 和硬几何错误，再看耗时；协议字节一致与图形质量是两类证据。 |
| 普通 DAG 有没有倒退？ | `pnpm bench:dag --check`；折点加 `--bends`，自由端点再加 `--free` | 交叉与占宽 94 图、折点 118 图，逐图核对输入哈希与实际路线。 |
| 拖动时能否对准端口？ | `pnpm bench:react-flow` | 打开打印的本地地址，读 `window.dragStats`。千节点用 `/?size=32`。 |
| 换浏览器后还能拖吗？ | `pnpm exec playwright install chromium firefox webkit`，再运行 `node interactive/browser-smoke.mjs webkit` 等 | 49 节点画布验证一次实际拖动、端口和旧边复用，不以机器耗时作为通过条件。 |
| 怎样回放业务图？ | `pnpm shadow -- --input /path/to/deidentified.jsonl --out ./reports/local` | 数据先脱敏，只在本地跑，勿将业务图册放入公开 CI。 |

## 已有证据

- [118 张图的逐图数据](interactive/results/bends-default-2026-12-09.json)：默认 96 张折点减少、22 张持平；允许自由接线面时 118 张均改善。
- [桌面 Chromium 拖动记录](interactive/results/editing-2026-12-09.json)：1,024 节点、1,984 条边，三次局部拖动共 38 次更新，布线 P95 为 3.4 ms，中位复用 1,980 条旧边。这不是移动端帧率或业务长会话的保证。
- [三种浏览器实测](interactive/results/browser-smoke-2026-12-09.json)：在 Linux 的 49 节点、84 条边画布上，Chromium、Firefox、WebKit 均完成真实拖动，每次更新至少复用 80 条旧边，未出现端口误接或空路线。这不等于真机 Safari 或移动设备的性能结论。

[指标口径与维护基线](METHODOLOGY.md) · [贡献](CONTRIBUTING.md) · [安全与数据](SECURITY.md) · [更新记录](CHANGELOG.md)。本仓库原创代码、样例使用 [MIT 许可证](LICENSE)；外部对照工具保留各自的许可证。
