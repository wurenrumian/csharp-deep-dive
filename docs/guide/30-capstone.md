---
title: 30. 收官：一个跑得起来的小系统
---

# 30. 收官：一个跑得起来的小系统

三十章，从 `Console.WriteLine` 到一个分层系统。这一章不讲新语法，只把前面攒下的零件装成一个能跑的系统。

装不起来的零件不算学会。所以这一章的所有代码，都在本机 `dotnet run` 跑过。

## 目标

一个订单报表工具：读一批订单，按策略算折扣，在终端打一张表。

要求它同时满足四件事：

- `dotnet run` 能跑，`dotnet test` 能过。
- 换数据源只改一个文件（`Infrastructure`）。
- 加一个折扣策略不改任何现有类。
- 日志、配置、参数各就各位，没有一处写死的连接串。

这四条验收标准，正好用上前面二十九章讲过的绝大多数工具。

## 目录树

```text
Orders.sln
src/
  Orders.Domain/           实体、值对象、领域规则。零依赖
  Orders.Application/      用例、端口接口
  Orders.Infrastructure/   仓储实现、CSV 读取
  Orders.Cli/              组合根、DI 装配、参数解析
tests/
  Orders.Tests/            单元测试
```

Domain 的工程文件里没有一条 `ProjectReference`：

```xml
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <TargetFramework>net8.0</TargetFramework>
    <Nullable>enable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
    <TreatWarningsAsErrors>true</TreatWarningsAsErrors>
  </PropertyGroup>
</Project>
```

`Application` 引用 `Domain`，`Infrastructure` 引用 `Application`，`Cli` 引用三者。测试项目只引用 `Application` 和 `Domain`，不需要知道 CSV 的存在。

## Domain：规则不认识数据库

金额是值对象。`decimal` 加一个币种才叫金额，两个字段必须一起动：

```csharp
public readonly record struct Money(decimal Amount, string Currency)
{
    public static Money Zero(string currency) => new(0m, currency);

    public static Money operator +(Money left, Money right) => left.Currency == right.Currency
        ? new Money(left.Amount + right.Amount, left.Currency)
        : throw new InvalidOperationException($"币种不一致: {left.Currency} / {right.Currency}");

    public static Money operator *(Money money, decimal factor)
        => new(money.Amount * factor, money.Currency);

    public static Money operator -(Money left, Money right) => left + (right * -1m);

    public bool IsGreaterThan(decimal threshold) => Amount > threshold;

    public override string ToString() => $"{Amount:0.00} {Currency}";
}
```

`record struct` 给你值语义和 `ToString`，`readonly` 让它不可变。重载 `+` 之后，币种不一致在加法那一刻就炸，而不是等到报表里出现一行 `299.00 + 89.00 USD`。**把规则写进类型，比写进注释强。**

订单是聚合根。它自己算总价，不让外部拼：

```csharp
public sealed record OrderLine(string Sku, string ProductName, Money UnitPrice, int Quantity)
{
    public Money Subtotal => UnitPrice * Quantity;
}

public sealed class Order
{
    private readonly List<OrderLine> _lines;

    public Order(string orderNo, string customer, IEnumerable<OrderLine> lines)
    {
        if (string.IsNullOrWhiteSpace(orderNo))
        {
            throw new ArgumentException("订单号不能为空", nameof(orderNo));
        }

        OrderNo = orderNo;
        Customer = customer;
        _lines = lines.ToList();

        if (_lines.Count == 0)
        {
            throw new ArgumentException("订单至少要有一行", nameof(lines));
        }
    }

    public string OrderNo { get; }

    public string Customer { get; }

    public IReadOnlyList<OrderLine> Lines => _lines;

    public Money Total => _lines.Aggregate(Money.Zero(Currency), (sum, line) => sum + line.Subtotal);

    private string Currency => _lines[0].UnitPrice.Currency;
}
```

这里有三处防呆设计。`_lines` 私有，对外只给 `IReadOnlyList<OrderLine>`，调用方只能读不能改。构造器卡住两道校验，非法订单根本创建不出来。`Total` 现算不存，避免存下两份互相打架的真相。

折扣是策略。接口只有一个问题：「这单该减多少钱」：

```csharp
public interface IDiscountPolicy
{
    string Name { get; }

    Money DiscountFor(Order order);
}

public sealed class VolumeDiscountPolicy : IDiscountPolicy
{
    public string Name => "满100九折";

    public Money DiscountFor(Order order)
    {
        Money total = order.Total;
        return total.IsGreaterThan(100m) ? total * 0.10m : Money.Zero(total.Currency);
    }
}

public sealed class CouponPolicy : IDiscountPolicy
{
    public string Name => "新人券15元";

    public Money DiscountFor(Order order)
    {
        Money total = order.Total;
        return new Money(Math.Min(15m, total.Amount), total.Currency);
    }
}
```

第 9 章的接口在这里直接派上用场：加第三个折扣策略只需新建一个类，`OrderReportService` 一行不用改。

## Application：用例只声明「我需要什么」

```csharp
public interface IOrderRepository
{
    IReadOnlyList<Order> LoadAll();
}

public sealed record OrderReportRow(
    string OrderNo, string Customer, Money Total, Money Discount, string Policy, Money Payable);
```

端口由使用方定义。`IOrderRepository` 定义在 `Application` 里而不是 `Infrastructure` 里，谁需要就由谁定接口，依赖箭头才指得向内。

```csharp
public sealed class OrderReportService
{
    private readonly IOrderRepository _repository;
    private readonly IReadOnlyList<IDiscountPolicy> _policies;
    private readonly ILogger<OrderReportService> _logger;

    public OrderReportService(
        IOrderRepository repository,
        IEnumerable<IDiscountPolicy> policies,
        ILogger<OrderReportService> logger)
    {
        _repository = repository;
        _policies = policies.ToList();
        _logger = logger;

        if (_policies.Count == 0)
        {
            throw new ArgumentException("至少要注册一个折扣策略", nameof(policies));
        }
    }

    public IReadOnlyList<OrderReportRow> BuildReport(decimal minAmount)
    {
        IReadOnlyList<Order> orders = _repository.LoadAll();
        _logger.LogInformation("读到 {Count} 张订单，{PolicyCount} 个策略", orders.Count, _policies.Count);

        List<OrderReportRow> rows = new();

        foreach (Order order in orders)
        {
            if (order.Total.Amount < minAmount)
            {
                continue;
            }

            (IDiscountPolicy policy, Money discount) = PickBest(order);
            rows.Add(new OrderReportRow(
                order.OrderNo, order.Customer, order.Total, discount, policy.Name,
                order.Total - discount));
        }

        return rows.OrderByDescending(row => row.Payable.Amount).ToList();
    }

    // 多个策略，取减得最多的那个
    private (IDiscountPolicy Policy, Money Discount) PickBest(Order order)
        => _policies
            .Select(policy => (Policy: policy, Discount: policy.DiscountFor(order)))
            .MaxBy(pair => pair.Discount.Amount);
}
```

三个依赖全在构造器里：仓储、策略集合、日志。构造器收 `IEnumerable<IDiscountPolicy>` 是 DI 容器的约定，意思是把所有注册过的策略全传进来，以后加新策略不用改这里。

它不知道数据从 CSV 来，也不知道结果打到终端，单测时这两样都不需要启动。

## Infrastructure：换个数据源只改这个文件

```csharp
public sealed class CsvOrderRepository : IOrderRepository
{
    private const string ResourceName = "orders.csv";

    private readonly string _currency;
    private readonly ILogger<CsvOrderRepository> _logger;

    public CsvOrderRepository(string currency, ILogger<CsvOrderRepository> logger)
    {
        _currency = currency;
        _logger = logger;
    }

    public IReadOnlyList<Order> LoadAll()
    {
        using Stream stream = typeof(CsvOrderRepository).Assembly
            .GetManifestResourceStream(ResourceName)
            ?? throw new InvalidOperationException($"找不到内嵌资源 {ResourceName}");
        using StreamReader reader = new(stream, Encoding.UTF8);

        Dictionary<string, string> customers = new();
        Dictionary<string, List<OrderLine>> grouped = new();

        _ = reader.ReadLine();   // 丢掉表头

        while (reader.ReadLine() is { } line)
        {
            if (string.IsNullOrWhiteSpace(line))
            {
                continue;
            }

            string[] cells = line.Split(',');
            if (cells.Length != 6)
            {
                _logger.LogWarning("列数不对，跳过: {Line}", line);
                continue;
            }

            string orderNo = cells[0].Trim();
            customers[orderNo] = cells[1].Trim();

            if (!grouped.TryGetValue(orderNo, out List<OrderLine>? lines))
            {
                lines = new List<OrderLine>();
                grouped[orderNo] = lines;
            }

            lines.Add(new OrderLine(
                cells[2].Trim(),
                cells[3].Trim(),
                new Money(decimal.Parse(cells[4], CultureInfo.InvariantCulture), _currency),
                int.Parse(cells[5], CultureInfo.InvariantCulture)));
        }

        return grouped
            .Select(pair => new Order(pair.Key, customers[pair.Key], pair.Value))
            .OrderBy(order => order.OrderNo)
            .ToList();
    }
}
```

数据在 `orders.csv` 里，通过 `<EmbeddedResource Include="orders.csv" LogicalName="orders.csv" />` 编进 dll：

```text
order_no,customer,sku,product,unit_price,qty
ORD-1001,张伟,KB-01,机械键盘,299.00,1
ORD-1001,张伟,MS-02,鼠标垫,39.00,2
ORD-1002,李娜,MN-27,27寸显示器,1099.00,1
```

这里有两个细节。用 `LogicalName` 把资源名定死成 `orders.csv`，代码里不用猜命名空间前缀。数字解析显式传 `InvariantCulture`，否则在德语区机器上 `299.00` 会被读成 `29900`（当地小数点是逗号）。

## Cli：组合根只有一处

参数解析，优先级是命令行大于配置：

```csharp
public static CliOptions Parse(string[] args, IConfiguration config)
{
    decimal minAmount = config.GetValue<decimal?>("Report:MinAmount") ?? 0m;
    int top = config.GetValue<int?>("Report:Top") ?? 5;
    bool verbose = false;

    for (int i = 0; i < args.Length; i++)
    {
        switch (args[i])
        {
            case "--min-amount":
                minAmount = decimal.Parse(args[++i], CultureInfo.InvariantCulture);
                break;
            case "--top":
                top = int.Parse(args[++i], CultureInfo.InvariantCulture);
                break;
            case "--verbose":
                verbose = true;
                break;
            default:
                throw new ArgumentException($"认不出的参数: {args[i]}");
        }
    }

    return new CliOptions { MinAmount = minAmount, Top = top, Verbose = verbose };
}
```

`Program` 是组合根。配置、日志、DI 全在这里：

```csharp
public static int Main(string[] args)
{
    IConfiguration config = new ConfigurationBuilder()
        .SetBasePath(AppContext.BaseDirectory)
        .AddJsonFile("appsettings.json", optional: false)
        .AddEnvironmentVariables("ORDERS_")
        .Build();

    CliOptions options = CliOptions.Parse(args, config);

    ServiceCollection services = new();

    services.AddLogging(builder => builder
        .AddSimpleConsole(console =>
        {
            console.SingleLine = true;
            console.TimestampFormat = "HH:mm:ss ";
        })
        .SetMinimumLevel(options.Verbose ? LogLevel.Debug : LogLevel.Information));

    string currency = config["Currency"] ?? "CNY";

    // 需要构造参数，所以用工厂委托注册
    services.AddSingleton<IOrderRepository>(provider => new CsvOrderRepository(
        currency,
        provider.GetRequiredService<ILogger<CsvOrderRepository>>()));

    services.AddSingleton<IDiscountPolicy, VolumeDiscountPolicy>();
    services.AddSingleton<IDiscountPolicy, CouponPolicy>();
    services.AddSingleton<OrderReportService>();

    using ServiceProvider provider = services.BuildServiceProvider(
        new ServiceProviderOptions { ValidateScopes = true });

    IReadOnlyList<OrderReportRow> rows = provider
        .GetRequiredService<OrderReportService>()
        .BuildReport(options.MinAmount);

    ReportPrinter.Print(rows, options.Top, Console.Out);
    return 0;
}
```

`appsettings.json` 只放两件事：币种和报表默认值。环境变量用 `ORDERS_` 前缀覆盖（`ORDERS_Currency=USD` 这类），命令行再覆盖环境变量。

所有具体类的 `new` 都在这四十行里，业务代码里一处也找不到。这就是组合根。

## 跑起来

```bash
dotnet run --project src/Orders.Cli
```

```text
10:39:48 info: Orders.Application.OrderReportService[0] 读到 7 张订单，2 个策略
订单号    客户        总额     优惠 策略                 应付
------------------------------------------------------------------
ORD-1002  李娜     1099.00   109.90 满100九折          989.10
ORD-1004  赵敏      988.00    98.80 满100九折          889.20
ORD-1001  张伟      377.00    37.70 满100九折          339.30
ORD-1007  吴静      258.00    25.80 满100九折          232.20
ORD-1005  孙悦      199.00    19.90 满100九折          179.10
------------------------------------------------------------------
共 7 张订单，显示前 5 张。
```

带参数：

```bash
dotnet run --project src/Orders.Cli -- --min-amount 100 --top 3
```

```text
10:39:56 info: Orders.Application.OrderReportService[0] 读到 7 张订单，2 个策略
订单号    客户        总额     优惠 策略                 应付
------------------------------------------------------------------
ORD-1002  李娜     1099.00   109.90 满100九折          989.10
ORD-1004  赵敏      988.00    98.80 满100九折          889.20
ORD-1001  张伟      377.00    37.70 满100九折          339.30
------------------------------------------------------------------
共 5 张订单，显示前 3 张。
```

`ORD-1003`（89.70）和 `ORD-1006`（39.00）被 `--min-amount 100` 挡掉了，所以剩下五张。这两单本来会命中 `CouponPolicy` 减 15，被过滤后报表里看不到，所以日志里专门留着「读到 7 张」方便对照。

## 一条链路

从敲下回车到看见表格，中间发生了什么：

1. `Main` 读 `appsettings.json` 和环境变量，得到币种与默认参数。
2. `CliOptions.Parse` 用命令行覆盖默认值，得到一个不可变对象。
3. `ServiceCollection` 注册三层：仓储（工厂委托，要币种和日志）、两个策略、报表服务。
4. `BuildServiceProvider` 把注册编成解析器；`GetRequiredService<OrderReportService>()` 触发构造：容器先造 `CsvOrderRepository`（顺带拿到日志），再把两个策略塞成 `IEnumerable`，最后造出服务。
5. `BuildReport` 调仓储，仓储从内嵌资源读 CSV、按订单号分组、造出 `Order` 对象。
6. 每个订单按总额过滤，再让两个策略各算一次，取减得最多的那个，拼成 `OrderReportRow` 并按应付金额降序排好。
7. `ReportPrinter` 截出前 `Top` 条、补空格（中文占两个字符宽，按 `char` 数补会歪）、输出到终端。

七个步骤，每一步的输入输出都由类型卡住。就像第 25 章说的「csproj 是构建契约」一样，整条链路都靠签名校验，不靠口头约定。

## 工程之美

回头看前面二十九章，C# 的各项机制都在干同一件事：把原本靠人记的约束交给编译器和工具去拦。

语言层把三类容易出错的事实写进了类型：`struct` 和 `class` 区分值与引用，`string` 和 `string?` 区分能不能为空，`IDisposable` 和 `using` 明确资源由谁释放。改动任何一处签名，调用点在编译期立刻报错。至于抛出的异常类型，C# 不把它写进方法签名，所以第 28 章才用 `Assert.Throws` 把错误契约补上。

工具层接住剩下的契约。`csproj` 管死目标框架、可空开关和项目引用方向。NuGet 配上中央包管理与 `packages.lock.json`，把依赖版本变更锁进 Git 提交。`dotnet test` 把业务规则的边界结果变成可执行断言。这三份文件都在仓库里，CI 每次构建都会自动核对。

设计层落地到具体代码也很直白。项目分层靠 `ProjectReference` 拦住反向引用，组合靠构造器参数写出来，所有 `new` 收进组合根。一个类能不能脱离 IO 直接 `new` 出来单测，扫一眼构造器就能判断。

这些规则在别的语言里多半靠代码评审和架构图维持。C# 倾向于把能静态检查的尽量放进类型系统和构建配置。静态拦不住的开销（比如热路径里的堆分配），再交给 `GC.GetAllocatedBytesForCurrentThread` 和 BenchmarkDotNet 去量。

回到第 0 章开头的问题。前面学过的 `var`、`async`、`record`、`using`，省掉的不只是敲键盘，还把状态机、值相等和 `finally` 释放这些容易写漏的样板代码收口了。前提是你拆开看过它们底下的原貌，出问题时知道去哪查。

## 接下来去哪

这本书到这里就完了，C# 没有。按你接下来想做的事挑：

- **Web 服务**：ASP.NET Core。最小 API 一天能上手，重点看中间件管线、模型绑定和 `WebApplicationFactory` 集成测试。
- **数据访问**：EF Core。先把「DbContext 是 Scoped」这件事想明白（第 26 章的捕获依赖），再学迁移和查询翻译。
- **服务间通信**：gRPC。`protobuf` 的契约比 JSON 硬，适合内部服务。
- **桌面与移动**：MAUI。XAML 的绑定模型和本书讲的类型系统是两套思路，可以对照着看。
- **编译期代码生成**：Roslyn 源生成器。把重复代码从运行时搬到编译期，`System.Text.Json` 的序列化器就是这么来的。
- **性能**：BenchmarkDotNet（测量）、`dotnet-counters`（实时看 GC 和线程池）、`dotnet-trace`（采样火焰图）。第 29 章的实验可以用它们做到工业级。
- **语言本身**：读一遍 C# 语言规范里 `struct`、`record`、`pattern matching` 三节。你会发现本书很多「近似还原」在规范里有精确定义。

::: recap

这个能交付的 C# 系统结构很固定：Domain 零依赖，Application 声明端口，Infrastructure 实现端口，Cli 是唯一的组合根。依赖箭头只朝内，靠 `ProjectReference` 锁死，不靠自觉。

验收一套工程是否站得住，只看两件事。改完代码跑 `dotnet build` 和 `dotnet test`，破坏性改动能不能立刻报红；加新策略或换数据源时，核心业务层能不能一行不改。

把这一章的四层工程在本地建出来，跑通 `dotnet run` 和 `dotnet test`。然后动手做两处改动验证边界：新增第三个 `IDiscountPolicy` 实现并在 `Program` 注册，再把 `CsvOrderRepository` 换成另一种数据源实现。改完如果 `Orders.Domain`、`Orders.Application` 和 `Orders.Tests` 一行代码都不用动，这套骨架才算真正落在你手里。
:::
