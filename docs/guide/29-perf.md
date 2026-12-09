---
title: 29. 分配、Span 与性能直觉
---

# 29. 分配、Span 与性能直觉

到这一章，你写的代码已经能跑、能测、能部署。还剩最后一个问题：跑起来花多少资源。

先立条规矩：没有 profile 的优化都是猜。你觉得自己知道热点在哪，通常不知道；你知道的那个热点，通常只占 3%。这一章先讲怎么看清资源花在哪，再看 C# 提供的零分配工具。

## 问题

.NET 的 GC 很能干，能干到你感觉不到它在工作。于是「分配」变成了一个隐形的成本项：不报错、不报警、只在压力大的时候表现为 CPU 高、延迟抖动、GC 停顿。

分配从哪来？大部分不是 `new` 一个业务对象：

- **装箱（boxing）**：`object o = 42;` 值类型被搬上堆。
- **字符串**：拼接、`Substring`、`Split`、`ToUpper`，每个都产出新对象。
- **闭包**：lambda 捕获了外部变量，编译器生成一个类。
- **`params` 数组**：每次调用都新建一个数组。
- **LINQ**：链式调用中间那堆迭代器对象。
- **异常**：`throw` 一次就是一次分配加一次栈展开。

这些都很小，几十字节。问题是它们出现在循环里、请求里、每秒几万次。**每次 40 字节乘以每秒十万次，就是每秒 4 MB 的垃圾。**

## 先学会测量

把计时器和统计口径建立起来，比记住任何优化技巧都重要。这一章的所有数字，都是下面这个函数量出来的：

```csharp
private static string _sink = "";

private static long Alloc(Action action)
{
    action();                                            // 预热：JIT 和池子先动起来
    long before = GC.GetAllocatedBytesForCurrentThread();
    action();
    return GC.GetAllocatedBytesForCurrentThread() - before;
}
```

`GC.GetAllocatedBytesForCurrentThread()` 返回当前线程累计分配的字节数。前后一减，就是这段代码分配了多少。它统计的是**分配量**，不是堆大小，所以中途有没有 GC 都不影响读数，比 `GC.GetTotalMemory` 准得多。

`_sink` 那个字段是防优化用的：把结果存进静态字段，编译器才不能把整段计算删掉。

## 核心实验：1000 次拼接

```csharp
const int N = 1000;

long concat = Alloc(() =>
{
    string s = "";
    for (int i = 0; i < N; i++)
    {
        s += i.ToString();
    }

    _sink = s;
});

long builder = Alloc(() =>
{
    StringBuilder sb = new StringBuilder();
    for (int i = 0; i < N; i++)
    {
        sb.Append(i);
    }

    _sink = sb.ToString();
});

long join = Alloc(() =>
{
    string[] parts = new string[N];
    for (int i = 0; i < N; i++)
    {
        parts[i] = i.ToString();
    }

    _sink = string.Join("", parts);
});
```

同一台机器、同一次运行的结果：

```text
拼接 1000 次 +=      :  2,840,456 字节
StringBuilder        :     14,712 字节
string.Join(数组)    :     36,232 字节
```

**差了 193 倍。** 两个数量级的差距，远超微优化的范畴。

根源在 `string` 不可变。执行 `s += i` 时，运行时会新建一个更长的字符串，把旧内容整段拷进去，再换引用。第 i 次迭代要重拷前面全部字符，1000 次下来累计复制约 140 万个字符，2.84 MB 就这么烧掉了。每次迭代都留下一个没人要的旧字符串，全部等 GC 收。

循环里用 `+=`，分配量随 N 平方增长：O(n²) 次复制，加上 O(n²) 堆垃圾。

`StringBuilder` 内部是一个可增长的 `char` 数组，追加是写数组，扩容才复制。1.5 万字节里绝大部分是最后那一次 `ToString()` 和扩容时的旧缓冲。

`string.Join` 的 36 KB 稍高，因为它先要一个 `string[]`，每个元素本来就得 `i.ToString()` 生成一个字符串。它省的是把最终拼接压成了一次。

经验法则：**循环里拼字符串，一律 `StringBuilder`。** 循环外拼两三个，`+` 更清楚，别为了省 40 字节把代码写难读。

## GC 的代数

GC 把堆分成三代：

- **Gen0**：新对象。回收极快（通常不到 1 毫秒），因为活下来的少，直接整段丢弃。
- **Gen1**：从 Gen0 幸存一次的。缓冲区，回收频率低一些。
- **Gen2**：活得久的。回收要扫描整个堆，可能几百毫秒。

在 .NET 里分配本身很便宜，就是把指针往上挪一下。真正花钱的是回收：Gen0 回收虽然快，但它会暂停业务线程；活得越久的对象，被反复搬运的次数越多。

优化的重点是**别在热路径上批量制造短命垃圾**。一个请求分配 50 个 40 字节的字符串听着不多，放到每秒十万个请求上就是每秒 200 MB 垃圾，Gen0 一秒要收几十次。业务代码一行没变，10% 的 CPU 已经烧在 GC 上了。

## string 的三种写法

```csharp
// 1. 循环外、少量拼接：直接用 +
string label = "订单 " + orderNo + " 共 " + count + " 行";

// 2. 循环内、次数不定：StringBuilder
StringBuilder sb = new();
foreach (OrderLine line in order.Lines)
{
    sb.Append(line.Sku).Append('x').Append(line.Quantity).Append(';');
}

// 3. 已知最终形状、追求零中间对象：string.Create
string padded = string.Create(8, count, (span, value) =>
{
    value.TryFormat(span, out int written, "D8");
});
```

`string.Create` 给你一段可写的 `Span<char>`，直接往里写，没有中间字符串。它适合格式化数字、拼固定宽度的报表列，`ReportPrinter` 里干的就是这种活。

代价是可读性。`string.Create` 的 lambda 里不要写复杂逻辑，否则三个月后没人看得懂。**只在真的测量出热点之后用它。**

## Span：不复制地看一段内存

解析一行 CSV，只需要第一列：

```csharp
string line = "ORD-1001,张伟,KB-01,机械键盘,299.00,1";

// 分配一个新字符串，40 字节
string orderNo = line.Substring(0, line.IndexOf(','));

// 零分配：只是一个 (指针, 长度) 的视图
ReadOnlySpan<char> slice = line.AsSpan(0, line.IndexOf(','));
```

同样的操作，1000 次的分配量：

```text
Substring 取前缀   :     40,000 字节
AsSpan 取前缀      :          0 字节
```

`Substring` 每次分 40 字节（16 字节对象头加上长度与对齐占 24 字节，再加 8 个字符的 16 字节）。`AsSpan` 则是 0 字节：`ReadOnlySpan<char>` 是 `ref struct`，里面只有一个引用和一个长度，**活在栈上，不产生堆对象**。

顺手也量了 `Split(',')[0]` 的版本：1000 次 272,000 字节。它先把整行切成六段，每段一个新字符串，再加一个 `string[]`。你只要第一列，它给了你六份垃圾。

`Span<T>` 能做的事远不止切片。`int.TryParse(ReadOnlySpan<char>, out int)`、`decimal.Parse(ReadOnlySpan<char>)` 都有 span 重载，从字符串里解析数字不用先切出来：

```csharp
static (decimal Price, int Quantity) ParsePriceAndQty(ReadOnlySpan<char> line)
{
    int lastComma = line.LastIndexOf(',');
    int prevComma = line.Slice(0, lastComma).LastIndexOf(',');

    decimal price = decimal.Parse(line.Slice(prevComma + 1, lastComma - prevComma - 1));
    int qty = int.Parse(line.Slice(lastComma + 1));

    return (price, qty);   // 全程只有一个 tuple，没有中间字符串
}
```

`"ORD-1001,张伟,KB-01,机械键盘,299.00,3"` 进去，`(299.00, 3)` 出来，分配 0 字节。

三条限制要记住：`Span<T>` 不能当普通类的字段、不能跨过 `await`、不能装箱。因为它指向的内存可能在栈上，出了作用域就没了，编译器用 `ref struct` 这条规则直接拦住。

## stackalloc 与 ArrayPool

小于几百字节的临时缓冲，可以直接放栈上：

```csharp
Span<byte> buffer = stackalloc byte[64];   // 不经过 GC
```

`stackalloc` 的分配成本就是移动栈指针，0 字节堆分配。但栈空间有限（默认 1 MB），别在循环里 `stackalloc`，每次迭代都会抬栈帧，迟早爆栈（编译器也会给你 CA2014 警告）。

大一点的缓冲，用池：

```csharp
ArrayPool<byte> pool = ArrayPool<byte>.Shared;

byte[] buffer = pool.Rent(4096);   // 可能比 4096 大，别假设长度
try
{
    // 用 buffer
}
finally
{
    pool.Return(buffer);           // 一定要还
}
```

```text
ArrayPool 租还 1000 次 :          0 字节
new byte[4096] 1000 次 :  4,152,000 字节
```

同样 1000 次，池是 0，`new` 是 4 MB。`Rent` 返回的数组长度**至少**是你请求的量，通常是 2 的幂，所以别写 `buffer.Length == 4096` 这种假设。

`Return` 放 `finally`，和第 18 章的 `Dispose` 一模一样：借了要还，异常路径也要还。池里的数组是脏的，需要清零就传 `clearArray: true`。

## 值类型：省的是分配，付的是复制

`struct` 不占堆，前提是它别被装箱，也别作为字段塞进一个 class 里（那时它跟着宿主一起在堆上，只是不额外分配）。一旦被装箱，堆分配照样来：

```csharp
object boxed = 42;          // 装箱：24 字节
```

```text
装箱 1000 次         :     24,040 字节
```

每次 24 字节（16 字节对象头加 4 字节 `int`，8 字节对齐后占 24 字节）。`List<int>` 不装箱（泛型特化），`ArrayList` 装箱（存 `object`），`Dictionary<int, string>` 的 key 不装箱，`interface` 变量接 struct 则装箱。

struct 越大，复制越贵。一个 128 字节的 struct 作为参数传值，每次调用都复制 128 字节；放在 `List<T>` 里，每次读出来也是复制。这时用 `in` 或 `ref readonly` 传只读引用：

```csharp
public readonly record struct Matrix3(
    double M11, double M12, double M13,
    double M21, double M22, double M23,
    double M31, double M32, double M33);

static double Trace(in Matrix3 m) => m.M11 + m.M22 + m.M33;   // 不复制
```

`in` 表示按只读引用传参，省的是复制开销，不改变分配位置。小于 16 字节（尤其不超过 8 字节指针大小）的小 struct 用 `in` 往往更慢，因为多了一次间接寻址。值不值得加，靠实测说了算。

## 什么时候不该优化

遇到下面这些情况，**不要优化**：

- 这段代码每秒跑不到一千次。省下的 40 字节在噪声里。
- 改了之后需要三行注释解释。可读性的损失是永久的，GC 的收益是一次性的。
- 你没测过。你觉得这里慢，和它真的慢，是两件事。
- 优化后 CPU 只降 0.1%，而且代码从五行变成二十行。
- 这段是错误处理、启动路径、配置解析。它们一年跑不了几次。
- 你在用 `Span` 改写一个本来就很清楚的 `Substring`，只因为它「更专业」。

动刀前先确认两件事：收益测得出来，改完的复杂度看得见。看不见成本的优化，通常是把复杂度转嫁给了下一个读代码的人。

真需要严肃测量时，用 BenchmarkDotNet。它处理预热、多次迭代、统计分布、GC 计数、内存诊断，输出一张能贴进 PR 的表。`Stopwatch` 配循环跑出来的多半是噪声，JIT 分层编译会让前几十次调用慢十倍，不预热直接测，测出来的全是 JIT 开销。

## 收束

做性能优化，核心是**看清预算花在哪**。线程、内存、GC 时间、连接数都是预算，堆分配最容易失控，因为它从不报错。

C# 提供 `Span<T>`、`stackalloc`、`ArrayPool`、`struct` 和 `in`，是让你在需要时能切到零分配档位：平时怎么清楚怎么写，测出热点再针对性替换。如果一上来把所有代码全部 `Span` 化，最后只会留下一堆没人敢改、也没快多少的代码。

::: recap

- 先测量再优化。`GC.GetAllocatedBytesForCurrentThread()` 量分配量，`BenchmarkDotNet` 量时间。
- 堆分配的大头往往来自字符串、装箱、闭包、LINQ 中间对象和 `params` 数组，很少是业务对象本身。
- 循环里 `+=` 拼字符串是 O(n²) 复制加 O(n²) 垃圾：1000 次 2.8 MB，`StringBuilder` 14 KB。
- `Span<T>` 是栈上的视图，切片零分配：`Substring` 1000 次 40 KB，`AsSpan` 0。
- `ArrayPool` 租还零分配，但 `Rent` 回来的数组可能比请求的大，且必须 `Return` 在 `finally`。
- struct 省分配但付复制；`in` 省复制，小于 16 字节时通常不划算。
- 优化的收益要能被测量，成本要能被看见；可读性优先，热路径优先。
:::

## 练习

1. 用 `Alloc` 量一下你自己的项目：哪个方法分配最多？从 `dotnet-counters` 的 `gc-heap-size` 和 `alloc-rate` 开始看。
2. 把报表输出里的逐列拼接改成 `string.Create`，量一下 1000 行报表的分配差。
3. 写一个 `TryParseOrderLine(ReadOnlySpan<char> line, out OrderLine value)`，全程不产生中间字符串，和 `Split` 版本对比分配量。
4. 给 `Matrix3` 写两个版本：`Trace(Matrix3 m)` 和 `Trace(in Matrix3 m)`，用 BenchmarkDotNet 对比。先猜结果，再跑。
