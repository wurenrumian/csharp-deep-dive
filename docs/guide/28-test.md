---
title: 28. 单元测试：可验证的设计
---

# 28. 单元测试：可验证的设计

第 26 章的 [`OrderService`](/guide/26-di) 现在通过构造器拿到一个 `IOrderRepository`。这个改动当时是为了「能换实现」。

这个改动还能让你不连数据库就验证一条业务规则。

比如这条：「订单总额大于 100，打九折」。

## 问题

这条规则的输入是一个订单，输出是一个金额。没有任何 IO。可如果 `OrderService` 里写死了 `new SqlOrderRepository("Server=prod;...")`，你想验证它，就得：

- 准备好一个真的 SQL Server；
- 插几条金额刚好在 100 上下的订单；
- 跑你的方法；
- 去数据库里读结果；
- 清理数据。

一次测试五秒钟，CI 上跑两百个用例就是十七分钟。而且测红了根本分不清错在哪：数据库连不上、表结构改了、别人刚清了库，都会让这条测试挂掉。

单元测试的定义就一句：**不碰进程外的东西，毫秒级跑完，只验证一段逻辑。** 达不到这三条，那叫集成测试。

## 建一个测试项目

```bash
dotnet new xunit -n Orders.Tests -o tests/Orders.Tests
dotnet add tests/Orders.Tests reference src/Orders.Application
dotnet add tests/Orders.Tests reference src/Orders.Domain
dotnet sln add tests/Orders.Tests
```

生成的 csproj 长这样（版本号以模板为准）：

```xml
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <TargetFramework>net8.0</TargetFramework>
    <Nullable>enable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
    <IsPackable>false</IsPackable>
  </PropertyGroup>
  <ItemGroup>
    <PackageReference Include="Microsoft.NET.Test.Sdk" Version="17.11.1" />
    <PackageReference Include="xunit" Version="2.9.2" />
    <PackageReference Include="xunit.runner.visualstudio" Version="2.8.2" />
  </ItemGroup>
  <ItemGroup>
    <ProjectReference Include="..\..\src\Orders.Application\Orders.Application.csproj" />
    <ProjectReference Include="..\..\src\Orders.Domain\Orders.Domain.csproj" />
  </ItemGroup>
  <ItemGroup>
    <Using Include="Xunit" />
  </ItemGroup>
</Project>
```

它刻意**没有引用 `Orders.Infrastructure`**。测试只依赖被测逻辑和它的契约，数据库实现在这里不存在。如果测试项目必须引用 Infrastructure 才能编译，说明有依赖漏抽了。

## Fact 与 Theory

`[Fact]` 是「跑一次，必须通过」。`[Theory]` 是「给一组数据，每条都跑一次」。边界条件用 `[Theory]` 写，比复制四个 `[Fact]` 好：

```csharp
public class VolumeDiscountPolicyTests
{
    [Theory]
    [InlineData(99, 0.0)]      // 差一块钱，不该打折
    [InlineData(100, 0.0)]     // 边界：等于不算「大于」
    [InlineData(150, 15.0)]
    [InlineData(1000, 100.0)]
    public void DiscountFor_TotalCrossesThreshold_ReturnsTenPercent(int amount, double expected)
    {
        Order order = OrderOf(amount);
        VolumeDiscountPolicy policy = new();

        Money discount = policy.DiscountFor(order);

        Assert.Equal((decimal)expected, discount.Amount);
    }
}
```

`[InlineData]` 是特性，参数只支持基础常量类型，不支持 `decimal`。所以这里用 `int` 收金额、`double` 收期望值再转，测试代码里这样写就行，直接写 `123.45m` 反而编不过。

跑起来，一条 `[Theory]` 在报告里是四行：

```text
已通过 DiscountFor_TotalCrossesThreshold_ReturnsTenPercent(amount: 99, expected: 0)
已通过 DiscountFor_TotalCrossesThreshold_ReturnsTenPercent(amount: 100, expected: 0)
已通过 DiscountFor_TotalCrossesThreshold_ReturnsTenPercent(amount: 150, expected: 15)
已通过 DiscountFor_TotalCrossesThreshold_ReturnsTenPercent(amount: 1000, expected: 100)
```

第 2 行是这条规则唯一容易写错的地方：`>` 还是 `>=`。把它钉在测试里，以后谁改成 `>=`，这一行立刻红。

## AAA 与命名

一个测试方法永远三段：

- **Arrange**：准备输入和替身。
- **Act**：调用被测方法，只有一行。
- **Assert**：断言输出。

命名用 `方法名_场景_期望`，因为测试失败时你看到的就是这串字：

```csharp
[Fact]
public void BuildReport_OneOrderOverThreshold_AppliesBestPolicy()
{
    // Arrange
    FakeOrderRepository repo = new FakeOrderRepository()
        .With("ORD-1", "张伟", 299m, 1);

    // Act
    IReadOnlyList<OrderReportRow> rows = Build(repo).BuildReport(minAmount: 0m);

    // Assert
    OrderReportRow row = Assert.Single(rows);
    Assert.Equal("满100九折", row.Policy);
    Assert.Equal(29.90m, row.Discount.Amount);
}
```

`BuildReport_OneOrderOverThreshold_AppliesBestPolicy` 读起来就是一句结论。反例是 `Test1`、`TestDiscount`、`ShouldWork`，失败时什么都看不出来，只能翻源码。

那个 `Build(repo)` 是个私有辅助方法，把两个策略和 `NullLogger` 塞进 `OrderReportService`，让每个测试的 Arrange 保持一行：

```csharp
private static OrderReportService Build(IOrderRepository repo)
    => new(repo,
        new IDiscountPolicy[] { new VolumeDiscountPolicy(), new CouponPolicy() },
        NullLogger<OrderReportService>.Instance);
```

`Act` 那一行也要守规矩：只调用一次。一个测试里调用两次被测方法，失败时你分不清是哪次的问题。

## 断言

最常用的四个：

| 断言 | 用途 |
| --- | --- |
| `Assert.Equal(expected, actual)` | 值相等，`decimal` 有精确重载 |
| `Assert.True(condition)` | 布尔条件，失败时只给 false |
| `Assert.Single(collection)` | 集合恰好一个元素，并把它返回出来 |
| `Assert.Throws<T>(action)` / `Assert.ThrowsAsync<T>(func)` | 断言抛出某种异常，并拿到异常对象 |

后两个更实用：`Assert.Single` 断言完顺手把元素返回出来，`Assert.Throws` 会把捕获到的异常交给你继续查消息。

```csharp
[Fact]
public void Order_EmptyOrderNo_Throws()
{
    OrderLine[] lines = { new("SKU-1", "商品", new Money(1m, "CNY"), 1) };

    ArgumentException ex = Assert.Throws<ArgumentException>(
        () => new Order("", "客户", lines));

    Assert.Contains("订单号", ex.Message);
}
```

**断言异常比断言返回值更能锁住契约。** 返回值告诉你「正常路径算出了什么」，异常告诉你「出错时外面该看到什么类型、带什么消息」。后者是调用方 `catch` 的依据，改了就是破坏性变更，而它极容易在重构中悄悄变化。

`Assert.ThrowsAsync` 还有一个隐性作用：它保证异常是**被 await 出来的**，不是 fire-and-forget 丢掉的。`async void` 里抛的异常没有任务承载，`ThrowsAsync` 根本抓不到，抓不到本身就说明签名写错了。

浮点数不能直接比：

```csharp
Assert.Equal(0.3, 0.1 + 0.2);      // 失败
Assert.Equal(0.3, 0.1 + 0.2, 3);   // 通过，小数点后 3 位内相等
```

第一条的真实输出是：

```text
Assert.Equal() Failure: Values differ
Expected: 0.29999999999999999
Actual:   0.30000000000000004
```

这是 IEEE 754 浮点数的通病，跟 C# 无关。算钱永远用 `decimal`，别用 `double`，前面 `Money` 里的金额字段也正是 `decimal`。

## 测试替身三兄弟

| 类型 | 干什么 | 例子 |
| --- | --- | --- |
| Stub | 返回固定值，让被测代码能往下走 | `IClock` 永远返回 `2026-01-01` |
| Fake | 一个能工作的简化实现 | 内存里的仓储，真的存进 `List` |
| Mock | 记录调用，事后断言「有没有被调用」 | 「`Save` 应该被调用一次」 |

三者都是手写的，一个类几十行。**先手写，别急着上 Moq。** 手写的替身你能看懂每一行，也能加自己的辅助方法（比如 `.With(...)` 链式构造）。等替身多到写不动了再引框架，大多数项目根本到不了那一天。

```csharp
public sealed class FakeOrderRepository : IOrderRepository
{
    private readonly List<Order> _orders = new();
    private readonly List<string> _calls = new();

    public IReadOnlyList<string> Calls => _calls;          // Mock 那一面：记录调用

    public FakeOrderRepository With(string orderNo, string customer, decimal unitPrice, int qty)
    {
        _orders.Add(new Order(orderNo, customer, new[]
        {
            new OrderLine("SKU-1", "测试商品", new Money(unitPrice, "CNY"), qty)
        }));
        return this;
    }

    public IReadOnlyList<Order> LoadAll()
    {
        _calls.Add(nameof(LoadAll));
        return _orders;                                     // Stub 那一面：返回准备好的数据
    }
}
```

同一个类同时是三兄弟：`With` 造数据是 Stub，`_orders` 真的被读写是 Fake，`Calls` 记录是 Mock。这三种叫法按**用途**分，不按类分。

## 难测等于设计问题

测试难写，根子多半出在被测代码上：

```csharp
public decimal Calculate(string orderNo)
{
    using SqlConnection conn = new SqlConnection("Server=prod;...");   // 写死在方法里
    conn.Open();
    // ...
}
```

这个方法无法测试，因为它自己决定了「去哪拿数据」。你能做的只有改它。

反过来，如果构造函数已经要求一个 `IOrderRepository`，测试就成了提供一个假的实现。第 26 章把依赖挪进构造器，换来的不止是能换实现，还有直接可测。

看一个类设计得干不干净，只问一句：能不能 `new` 出来立刻调用，不触发任何 IO？不能，说明它把某个外部依赖藏在内部了。

## 一个测试只失败于一个原因

反例：

```csharp
[Fact]
public void OrderWorks()
{
    Order order = new("ORD-1", "张伟", lines);
    Assert.Equal(3, order.Lines.Count);
    Assert.Equal(299m, order.Total.Amount);
    Assert.Equal("CNY", order.Total.Currency);
    Assert.True(order.Total.Amount > 0);
    Assert.NotNull(order.Customer);
}
```

它红了。哪条错了？你得跑起来看行号。前一条失败还会盖住后面的错，五个断言一次只报一个。

三个问题叠在一起：名字没说测什么、断言彼此无关、失败信息不足。

拆开写，每个测试一个断言组，失败时看名字就知道哪里坏了。测试挂掉时能多快定位根因，才决定这套测试值不值钱。

## 测试金字塔

| 层 | 数量 | 跑一次 | 测什么 |
| --- | --- | --- | --- |
| 单元 | 几百上千 | 毫秒 | 一条规则、一个分支、一个边界 |
| 集成 | 几十 | 秒 | 仓储真能读库、HTTP 路由真能通 |
| 端到端 | 几个 | 分钟 | 用户走完一条完整流程 |

原则是能放在下层就别放到上层。折扣算得对不对，单元测试就够。至于「CSV 文件真的能被内嵌进程序集并读出来」，只有集成测试能验证，那正是 `CsvOrderRepository` 该被测的地方。这部分该放进单独的集成测试项目去引用 `Infrastructure`，本章的单元测试项目刻意不引。

ASP.NET Core 的集成测试用 `WebApplicationFactory`，它把整个应用跑在内存里，不起端口，用 `HttpClient` 打进去。它只用来测请求管线通不通，不测业务规则。

## 时间与随机是不可测的依赖

```csharp
if (DateTime.Now.Month == customer.BirthMonth)   // 这个分支一年只能测一次
```

`DateTime.Now` 和 `Random` 跟 `new SqlConnection()` 一样，都是藏起来的依赖，会让每次运行结果漂移。办法是包一层接口：

```csharp
public interface IClock
{
    DateTimeOffset Now { get; }
}

public sealed class SystemClock : IClock
{
    public DateTimeOffset Now => DateTimeOffset.Now;
}

public sealed class FakeClock : IClock
{
    public FakeClock(DateTimeOffset now) => Now = now;

    public DateTimeOffset Now { get; set; }        // 测试里可以随便拨
}
```

生产环境注册 `SystemClock`，测试里注册 `FakeClock(new DateTimeOffset(2026, 3, 1, 0, 0, 0, TimeSpan.Zero))`。生日月、过期时间、缓存 TTL，全都变得可测。`Random` 同理：注入一个 `Random(seed: 42)`，或者抽一个 `INumberSource`。

## 坑

::: pitfall 三个让测试互相感染的习惯

**共享静态状态。** 一个测试把 `static int Counter` 改成 5，另一个测试假设它是 0。xUnit 默认并行跑不同的测试类，这类测试会随机变红，换台机器又换一种挂法。静态可变状态是测试的头号敌人，它让顺序变成了隐含依赖。

**测试依赖执行顺序。** 名字叫 `Step1_...`、`Step2_...`，靠字母序保证。xUnit 不保证顺序，也不该保证。需要共享前置条件的，用构造器（每个测试一个新实例）或 `IClassFixture`（显式共享），不要靠运气。

**用 `==` 比 `double`。** 上面已经演示过了，`0.1 + 0.2` 不等于 `0.3` 在浮点世界里是常态。金额用 `decimal`，物理量用 `Assert.Equal(expected, actual, precision)`，比值用 `Assert.Equal(expected, actual, tolerance)`。
:::

## 收束

测试证明不了代码完全正确，它的作用是在你改完代码后，几秒钟内指出哪里改坏了。

这个目标决定了测试该写成什么样：快（不碰 IO）、稳（不依赖时间和顺序）、窄（一个失败原因）。三条都做到，你才敢重构；做不到，测试会变成负担，然后被删掉。

而这三条能不能做到，取决于被测代码长什么样。第 26 章为了能换实现而做的构造器注入、显式依赖和窄接口，顺带把可测试性也解决掉了。

::: recap

- 单元测试的三个硬指标：不碰进程外资源、毫秒级、只验证一段逻辑。
- `[Fact]` 跑一次，`[Theory]` 加 `[InlineData]` 跑一组；边界条件（`>` 还是 `>=`）必须写进测试。
- AAA 三段，名字写 `方法_场景_期望`，`Act` 只有一行。
- 断言异常锁的是错误契约，比断言返回值更值钱；`double` 比较必须给精度。
- Stub 给数据、Fake 能工作、Mock 记调用；先手写，别急着引入框架。
- 难测说明设计有问题；一个测试只该失败于一个原因。
- `DateTime.Now` 和 `Random` 是依赖，用 `IClock` 这类接口隔离。
:::

## 练习

1. 给 `VolumeDiscountPolicy` 加一条「满 500 再减 20」，先写测试再写实现（红-绿-重构）。
2. 给 `CouponPolicy` 写一个测试，验证「订单金额小于券面值时，优惠不超过订单金额」。
3. 用 `IClock` 给 `CouponPolicy` 加一个「券 7 天后过期」，写两个测试：第 6 天可用，第 8 天不可用。
4. 把上一节那个五断言的 `OrderWorks` 拆成四个测试，每个只失败于一个原因。
