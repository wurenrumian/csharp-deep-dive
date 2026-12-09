---
layout: home

hero:
  name: C# 深潜
  text: 先看清骨架，再吃糖
  tagline: 一条从「一行行写死」到「体会工程之美」的路线。不用语法糖进考场，最后带着语法糖出厂。
  actions:
    - theme: brand
      text: 从序章开始
      link: /guide/00-why
    - theme: alt
      text: 看完整路线图
      link: /roadmap

features:
  - title: 先裸奔，再提速
    details: 前十八章刻意不用自动属性、var、lambda、LINQ。你手写过 get/set、手写过迭代器、手写过 try-finally 之后，才知道每一颗糖化掉的是什么。
  - title: 糖不是魔法
    details: 每个语法糖章节都会先还原「不加糖会长什么样」，再说明编译器替你补了什么。async 是状态机，LINQ 是方法链，foreach 是 try-finally + MoveNext。
  - title: 一路走到工程
    details: 最后一章段讲 csproj、NuGet、依赖注入、异步并发、单元测试与性能直觉——C# 真正好看的地方不在语法，在它把工程问题变成了类型问题。
---

## 这门课想解决什么

大多数 C# 教程从 `var list = new List<int> { 1, 2, 3 };` 开始。这句话里藏了七层抽象：类型推断、泛型、集合初始化器、属性、索引器、迭代协议、托管堆分配。

所以学完你会用，但不知道为什么好用，也说不清什么时候它会反咬你一口。

这门课的路线正好反过来。

<div class="vm-stage-grid">
  <a href="/guide/01-hello"><span class="stage-num">Stage Ⅰ</span><span class="stage-name">裸机</span><span class="stage-desc">一个程序由什么构成。类型、栈与堆、表达式、控制流、方法。全部展开写。</span></a>
  <a href="/guide/06-class"><span class="stage-num">Stage Ⅱ</span><span class="stage-name">对象</span><span class="stage-desc">class 与 struct 的分岔口，手写属性，接口与多态，以及继承什么时候是个陷阱。</span></a>
  <a href="/guide/11-array"><span class="stage-num">Stage Ⅲ</span><span class="stage-name">集合与泛型</span><span class="stage-desc">数组的边界，装箱的代价，手写 MyList&lt;T&gt;，拆开 foreach 看迭代协议。</span></a>
  <a href="/guide/15-delegate"><span class="stage-num">Stage Ⅳ</span><span class="stage-name">行为与失败</span><span class="stage-desc">委托、事件、异常、资源所有权。C# 的「控制反转」从这里开始。</span></a>
  <a href="/guide/19-property-sugar"><span class="stage-num">Stage Ⅴ</span><span class="stage-name">语法糖总攻</span><span class="stage-desc">自动属性、lambda、闭包、扩展方法、LINQ、async/await、模式匹配、可空性。</span></a>
  <a href="/guide/25-project"><span class="stage-num">Stage Ⅵ</span><span class="stage-name">工程之美</span><span class="stage-desc">csproj、NuGet、依赖注入、并发、测试、性能。把语言变成能交付的东西。</span></a>
</div>

## 怎么读

- **顺序读**。后面的糖章节会明确回头指向前面的裸机章节，跳读会断掉因果。
- **动手写**。每章末尾有练习，都是「把这一页的代码改成另一种写法」，不需要新建项目，`dotnet run` 一个文件就够。
- **不背语法**。真正要记住的只有判断：这个变量该放栈上还是堆上、这个失败该抛还是该返回、这个依赖该 new 还是该注入。

::: tip 关于环境
全书示例基于 **.NET 10 / C# 14**，绝大多数也能在 .NET 8 上直接跑。用 `dotnet --version` 确认版本；书里的代码可以直接丢进 `Program.cs`。用到更高版本才有的写法时，正文会标注。
:::

## 一句话路线

> 先用最笨的写法把语言拆开，再用编译器提供的糖重新装回去，最后发现那些糖其实是在替你做工程决策。
