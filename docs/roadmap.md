---
title: 路线图
---

# 路线图

一条 30 章的直线，每一章都假设你读完了前面所有章。左边栏是同一份顺序。

## Ⅰ · 裸机：只有语言本身

先假设 C# 没有任何现代特性。只有类型、变量、运算符、`if`、`for`、`static` 方法和 `new`。

<ul class="vm-chapter-list">
  <li><span class="n">01</span><span><span class="t">一个程序的最小构成</span><br><span class="d">Program 类、Main 方法、命名空间、程序集。为什么它能跑。</span></span></li>
  <li><span class="n">02</span><span><span class="t">类型、变量、栈与堆</span><br><span class="d">值类型与引用类型的分野。同一个赋值语句，在内存里是两件完全不同的事。</span></span></li>
  <li><span class="n">03</span><span><span class="t">表达式与运算符</span><br><span class="d">类型转换、溢出、短路求值、优先级。错误最常藏在这里。</span></span></li>
  <li><span class="n">04</span><span><span class="t">控制流：把判断写成路径</span><br><span class="d">if/else、switch、for/while。以及为什么嵌套过深是设计问题。</span></span></li>
  <li><span class="n">05</span><span><span class="t">方法、参数与 ref/out</span><br><span class="d">调用栈、参数传递的两种语义、重载决议。</span></span></li>
</ul>

## Ⅱ · 对象与类型的边界

现在是时候把数据和行为绑在一起了——但先别用自动属性。

<ul class="vm-chapter-list">
  <li><span class="n">06</span><span><span class="t">class：状态放在哪里</span><br><span class="d">字段、构造器、对象生命周期。引用类型的默认值为什么是 null。</span></span></li>
  <li><span class="n">07</span><span><span class="t">手写属性，理解封装</span><br><span class="d">get/set 手写一遍，你才知道「属性」不是语法糖，是契约。</span></span></li>
  <li><span class="n">08</span><span><span class="t">struct 与值语义</span><br><span class="d">复制、装箱、可变结构体的经典陷阱。</span></span></li>
  <li><span class="n">09</span><span><span class="t">interface、抽象类与多态</span><br><span class="d">调用方只依赖行为时，运行时怎么找到真正的实现。</span></span></li>
  <li><span class="n">10</span><span><span class="t">继承的边界与组合</span><br><span class="d">virtual/override 的真实成本，以及「优先组合」到底在说什么。</span></span></li>
</ul>

## Ⅲ · 集合、泛型与迭代

<ul class="vm-chapter-list">
  <li><span class="n">11</span><span><span class="t">数组与边界</span><br><span class="d">连续内存、索引越界、Length 的语义。</span></span></li>
  <li><span class="n">12</span><span><span class="t">从 object 到泛型</span><br><span class="d">没有泛型的年代怎么写容器，以及装箱/拆箱到底付出了什么。</span></span></li>
  <li><span class="n">13</span><span><span class="t">手写 MyList&lt;T&gt;</span><br><span class="d">容量翻倍、均摊 O(1)、删除的搬移。顺便解释 List&lt;T&gt; 的源码为什么长这样。</span></span></li>
  <li><span class="n">14</span><span><span class="t">foreach 的真相与迭代器</span><br><span class="d">IEnumerable/IEnumerator、yield return、以及编译器生成的迭代器类。</span></span></li>
</ul>

## Ⅳ · 委托、事件、异常与资源

<ul class="vm-chapter-list">
  <li><span class="n">15</span><span><span class="t">委托：方法也是值</span><br><span class="d">delegate 类型、多播链、Invoke。</span></span></li>
  <li><span class="n">16</span><span><span class="t">事件与观察者</span><br><span class="d">event 关键字加了什么保护，手写一遍订阅/退订。</span></span></li>
  <li><span class="n">17</span><span><span class="t">异常：错误也是契约</span><br><span class="d">栈展开、finally、什么时候该抛、什么时候该返回。</span></span></li>
  <li><span class="n">18</span><span><span class="t">using 与资源所有权</span><br><span class="d">IDisposable、try-finally 的等价形式、确定性释放。</span></span></li>
</ul>

## Ⅴ · 语法糖总攻

到这里你已经见过每一颗糖的原型。现在开始吃。

<ul class="vm-chapter-list">
  <li><span class="n">19</span><span><span class="t">属性与初始化器的糖</span><br><span class="d">自动属性、对象/集合初始化器、表达式体成员、目标类型 new、var。</span></span></li>
  <li><span class="n">20</span><span><span class="t">lambda 与闭包</span><br><span class="d">匿名方法 → lambda，捕获变量变成编译器生成的类。</span></span></li>
  <li><span class="n">21</span><span><span class="t">扩展方法与 LINQ</span><br><span class="d">扩展方法只是静态方法，查询语法只是方法链的另一种排版。</span></span></li>
  <li><span class="n">22</span><span><span class="t">async/await 是台状态机</span><br><span class="d">同步阻塞、Task 续体、状态机拆解，以及 async void 的坑。</span></span></li>
  <li><span class="n">23</span><span><span class="t">模式匹配与 record</span><br><span class="d">switch 表达式、位置模式、record 的相等性从哪来。</span></span></li>
  <li><span class="n">24</span><span><span class="t">可空性与 ?. ??</span><br><span class="d">nullable reference types 是编译期契约，?. 是短路，?? 是回退。</span></span></li>
</ul>

## Ⅵ · 工程之美

<ul class="vm-chapter-list">
  <li><span class="n">25</span><span><span class="t">csproj、解决方案与 NuGet</span><br><span class="d">项目文件即构建声明。多目标、传递依赖、锁定版本。</span></span></li>
  <li><span class="n">26</span><span><span class="t">依赖注入：把 new 交出去</span><br><span class="d">容器、生命周期、注册与解析。为什么构造函数注入不是仪式。</span></span></li>
  <li><span class="n">27</span><span><span class="t">异步工程与并发</span><br><span class="d">Task、CancellationToken、异步流、Channel、并发集合。</span></span></li>
  <li><span class="n">28</span><span><span class="t">单元测试：可验证的设计</span><br><span class="d">xUnit、AAA、测试替身，以及「难测」通常意味着设计问题。</span></span></li>
  <li><span class="n">29</span><span><span class="t">分配、Span 与性能直觉</span><br><span class="d">堆分配从哪来，struct 与栈上切片，以及什么时候不该优化。</span></span></li>
  <li><span class="n">30</span><span><span class="t">收官：一个跑得起来的小系统</span><br><span class="d">把前面所有东西装进一个分层、可测、可配置、可观测的小服务。</span></span></li>
</ul>

<div class="vm-stage-grid" style="margin-top:2.4rem">
  <a href="/guide/00-why"><span class="stage-num">Start here</span><span class="stage-name">0. 为什么先不吃糖</span><span class="stage-desc">先约定这门课的写法与判断标准。</span></a>
</div>
