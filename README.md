# C# 深潜

一本用 VitePress 写成的中文 C# 教程。三十章，一条直线：**先不用语法糖把语言拆开，再回头逐颗吃糖，最后走到工程。**

- 站点源码：`docs/`
- 写作规范：`.authoring/chapter-brief.md`
- 章节：`docs/guide/01-hello.md` … `docs/guide/30-capstone.md`

## 本地运行

```bash
npm install
npm run dev      # http://localhost:5173/csharp-deep-dive/
npm run build    # 产物在 docs/.vitepress/dist
npm run preview  # http://localhost:4173/csharp-deep-dive/
```

站点在 `docs/.vitepress/config.mts` 里设了 `base: '/csharp-deep-dive/'`，与线上子路径一致，所以本地开发也走 `http://localhost:5173/csharp-deep-dive/`。

## 部署

本站不再发布到 GitHub Pages，改由站长的站点服务器直接托管。

```bash
npm ci && npm run build
```

构建产物在 `docs/.vitepress/dist`。这个目录按 `/csharp-deep-dive/` 子路径对外提供，所以 `docs/.vitepress/config.mts` 里的 `base: '/csharp-deep-dive/'` 必须保留，否则资源路径对不上。

仓库里不再有部署工作流，构建和发布都不经过 Actions；服务端怎么取产物属于站长侧的事，不写在仓库里。

## 站点结构

| 路径 | 内容 |
| --- | --- |
| `docs/index.md` | 首页：六个阶段 |
| `docs/roadmap.md` | 30 章路线图 |
| `docs/guide/00-why.md` | 序章：为什么先不吃糖 |
| `docs/guide/01-18` | 裸机 → 对象 → 集合 → 行为（禁用语法糖） |
| `docs/guide/19-24` | 语法糖总攻（每颗糖都还原原型） |
| `docs/guide/25-30` | 工程之美 |
| `docs/.vitepress/config.mts` | 侧边栏、自定义块插件、搜索 |
| `docs/.vitepress/theme/custom.css` | 视觉系统 |

## 自定义块

正文里用五种语义块做视觉分层：

```md
::: bare
不用语法糖的版本
:::

::: sugar
用语法糖的版本
:::

::: pitfall
会咬人的写法
:::

::: deep
编译器/运行时细节
:::

::: recap
本章收束
:::
```

可以在冒号后跟自定义标题，例如 `::: bare 不用泛型的版本`。

## 内容约定

1. 第 1–18 章禁用自动属性、`var`、lambda、LINQ、表达式体成员、对象/集合初始化器、`?.`、`??`。
2. 第 19 章起每颗糖都要给出「不加糖」的对照。
3. 代码必须能编译运行，输出贴真实的。
4. 正文里的泛型写进反引号（`` `List<T>` ``），裸尖括号会被 Vue 当成组件。
