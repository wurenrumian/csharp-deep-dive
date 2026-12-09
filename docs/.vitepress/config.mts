import { defineConfig } from 'vitepress'
import container from 'markdown-it-container'

/**
 * 自定义块：把「裸机写法 / 语法糖 / 陷阱 / 深挖」做成统一的视觉标记。
 * 用法：
 *   ::: bare
 *   ::: sugar
 *   ::: pitfall
 *   ::: deep
 *   ::: recap
 */
const BLOCKS: Record<string, { label: string; icon: string }> = {
  bare: { label: '裸机写法', icon: '◇' },
  sugar: { label: '语法糖', icon: '◆' },
  pitfall: { label: '坑', icon: '▲' },
  deep: { label: '深挖一层', icon: '◎' },
  recap: { label: '收束', icon: '■' }
}

function blockPlugin(md: any) {
  const escapeHtml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

  // 标题是直接拼进 HTML 的，不经过 Markdown，所以 `<T>` 必须先转义，
  // 反引号也在这里换成真正的 code 元素。
  const renderLabel = (raw: string) =>
    escapeHtml(raw).replace(/`([^`]+)`/g, '<code>$1</code>')

  for (const [name, meta] of Object.entries(BLOCKS)) {
    md.use(container, name, {
      validate(params: string) {
        return params.trim().startsWith(name)
      },
      render(tokens: any[], idx: number) {
        const token = tokens[idx]
        if (token.nesting === 1) {
          const custom = token.info.trim().slice(name.length).trim()
          const label = renderLabel(custom || meta.label)
          return `<div class="vm-block vm-block-${name}"><p class="vm-block-title"><span class="vm-block-icon">${meta.icon}</span>${label}</p>\n`
        }
        return '</div>\n'
      }
    })
  }
}

const CH = 'guide/'

// 部署在 https://wurenrumian.github.io/csharp-deep-dive/ 下，
// 站点资源与路由都以此为前缀。
const BASE = '/csharp-deep-dive/'

export default defineConfig({
  lang: 'zh-CN',
  title: 'C# 深潜',
  description: '先不用语法糖，看清 C# 的骨架，再回头吃糖，最后体会工程之美。',

  base: BASE,

  cleanUrls: true,
  lastUpdated: true,
  metaChunk: true,

  head: [
    ['link', { rel: 'icon', href: `${BASE}logo.svg` }],
    ['meta', { name: 'theme-color', content: '#512bd4' }]
  ],

  markdown: {
    config: blockPlugin,
    theme: { light: 'github-light', dark: 'github-dark' },
    lineNumbers: true,
    anchor: { permalink: false }
  },

  themeConfig: {
    logo: '/logo.svg',
    outline: { level: [2, 3], label: '本页目录' },
    nav: [
      { text: '开始', link: `${CH}00-why` },
      { text: '路线图', link: '/roadmap' },
      {
        text: '六个阶段',
        items: [
          { text: 'Ⅰ 裸机', link: `${CH}01-hello` },
          { text: 'Ⅱ 对象', link: `${CH}06-class` },
          { text: 'Ⅲ 集合与泛型', link: `${CH}11-array` },
          { text: 'Ⅳ 委托与异常', link: `${CH}15-delegate` },
          { text: 'Ⅴ 语法糖', link: `${CH}19-property-sugar` },
          { text: 'Ⅵ 工程之美', link: `${CH}25-project` }
        ]
      }
    ],

    sidebar: {
      '/guide/': [
        {
          text: '序',
          collapsed: false,
          items: [
            { text: '0. 为什么先不吃糖', link: `${CH}00-why` }
          ]
        },
        {
          text: 'Ⅰ · 裸机：只有语言本身',
          collapsed: false,
          items: [
            { text: '1. 一个程序的最小构成', link: `${CH}01-hello` },
            { text: '2. 类型、变量、栈与堆', link: `${CH}02-types` },
            { text: '3. 表达式与运算符', link: `${CH}03-operators` },
            { text: '4. 控制流：把判断写成路径', link: `${CH}04-control` },
            { text: '5. 方法、参数与 ref/out', link: `${CH}05-methods` }
          ]
        },
        {
          text: 'Ⅱ · 对象与类型的边界',
          collapsed: false,
          items: [
            { text: '6. class：状态放在哪里', link: `${CH}06-class` },
            { text: '7. 手写属性，理解封装', link: `${CH}07-encapsulation` },
            { text: '8. struct 与值语义', link: `${CH}08-struct` },
            { text: '9. interface、抽象类与多态', link: `${CH}09-interface` },
            { text: '10. 继承的边界与组合', link: `${CH}10-inheritance-trap` }
          ]
        },
        {
          text: 'Ⅲ · 集合、泛型与迭代',
          collapsed: false,
          items: [
            { text: '11. 数组与边界', link: `${CH}11-array` },
            { text: '12. 从 object 到泛型', link: `${CH}12-generics` },
            { text: '13. 手写 MyList<T>', link: `${CH}13-my-list` },
            { text: '14. foreach 的真相与迭代器', link: `${CH}14-ienumerable` }
          ]
        },
        {
          text: 'Ⅳ · 委托、事件、异常与资源',
          collapsed: false,
          items: [
            { text: '15. 委托：方法也是值', link: `${CH}15-delegate` },
            { text: '16. 事件与观察者', link: `${CH}16-event` },
            { text: '17. 异常：错误也是契约', link: `${CH}17-exception` },
            { text: '18. using 与资源所有权', link: `${CH}18-dispose` }
          ]
        },
        {
          text: 'Ⅴ · 语法糖总攻',
          collapsed: false,
          items: [
            { text: '19. 属性与初始化器的糖', link: `${CH}19-property-sugar` },
            { text: '20. lambda 与闭包', link: `${CH}20-lambda` },
            { text: '21. 扩展方法与 LINQ', link: `${CH}21-extension-linq` },
            { text: '22. async/await 是台状态机', link: `${CH}22-async` },
            { text: '23. 模式匹配与 record', link: `${CH}23-pattern` },
            { text: '24. 可空性与 ?. ??', link: `${CH}24-nullable` }
          ]
        },
        {
          text: 'Ⅵ · 工程之美',
          collapsed: false,
          items: [
            { text: '25. csproj、解决方案与 NuGet', link: `${CH}25-project` },
            { text: '26. 依赖注入：把 new 交出去', link: `${CH}26-di` },
            { text: '27. 异步工程与并发', link: `${CH}27-async-eng` },
            { text: '28. 单元测试：可验证的设计', link: `${CH}28-test` },
            { text: '29. 分配、Span 与性能直觉', link: `${CH}29-perf` },
            { text: '30. 收官：一个跑得起来的小系统', link: `${CH}30-capstone` }
          ]
        }
      ]
    },

    socialLinks: [],

    search: {
      provider: 'local',
      options: {
        translations: {
          button: { buttonText: '搜索文档', buttonAriaLabel: '搜索文档' },
          modal: {
            noResultsText: '没有找到结果',
            resetButtonTitle: '清空',
            footer: {
              selectText: '选择',
              navigateText: '切换',
              closeText: '关闭'
            }
          }
        }
      }
    },

    docFooter: { prev: '上一章', next: '下一章' },
    returnToTopLabel: '回到顶部',
    sidebarMenuLabel: '目录',
    darkModeSwitchLabel: '主题',
    lightModeSwitchTitle: '切换到浅色',
    darkModeSwitchTitle: '切换到深色',
    lastUpdated: { text: '最后更新于' },
    footer: {
      message: '先看清骨架，再吃糖。',
      copyright: 'C# 深潜 · 教学站点'
    }
  }
})
