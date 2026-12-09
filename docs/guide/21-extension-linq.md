---
title: 21. 扩展方法与 LINQ
---

# 21. 扩展方法与 LINQ

[第 14 章](/guide/14-ienumerable)你用 `yield return` 写过 `Countdown` 和 `Take`。它们都能延迟执行，都能只遍历一遍，看起来已经是「函数式」的样子了。

但需求一变，问题就来。今天要「金额大于 100 的订单」，明天要「按国家分组再取前三」，后天要「先排序再过滤」。每来一个组合，你就得写一个新方法，或者在调用点写一个 `foreach` 加一堆 `if`。算子本身只有几个，组合方式却有无数种。

LINQ 解决的是算子组合问题，它的底座是扩展方法。

## 问题

你想给 `int` 加一个 `IsEven()`。`int` 是标准库的类型，改不了源码；继承它也不行，因为它是 `struct`，天生不能被继承。

旧的答案是写一个静态工具类：

```csharp
public static class IntHelper
{
    public static bool IsEven(int value)
    {
        return value % 2 == 0;
    }
}
```

调用写成 `IntHelper.IsEven(4)`。能用，但读起来是「工具类对这个值做了什么」，而不是「这个值自己带的能力」。一旦多层套娃就更难看：`IntHelper.IsOdd(IntHelper.PlusOne(IntHelper.Abs(x)))`。

扩展方法只做一件事，**允许你把静态方法写在接收者的位置上**。

## 裸机写法：自己写一个 `Where`

::: bare 扩展方法加手写算子
```csharp title="Program.cs"
using System;
using System.Collections.Generic;

public static class IntExtensions
{
    public static bool IsEven(this int value)
    {
        return value % 2 == 0;
    }
}

public static class MyLinq
{
    public static IEnumerable<T> Where<T>(this IEnumerable<T> source, Func<T, bool> predicate)
    {
        foreach (T item in source)
        {
            if (predicate(item))
            {
                yield return item;
            }
        }
    }

    public static IEnumerable<TResult> Select<T, TResult>(this IEnumerable<T> source, Func<T, TResult> selector)
    {
        foreach (T item in source)
        {
            yield return selector(item);
        }
    }
}

public class Order
{
    public string Id { get; init; } = "";
    public decimal Amount { get; init; }
}

public class Program
{
    static void Main()
    {
        Console.WriteLine("4.IsEven() = " + 4.IsEven());
        Console.WriteLine("7.IsEven() = " + 7.IsEven());

        List<Order> orders = new List<Order>
        {
            new Order { Id = "A", Amount = 80m },
            new Order { Id = "B", Amount = 220m },
            new Order { Id = "C", Amount = 150m }
        };

        IEnumerable<string> names = orders
            .Where(o => o.Amount > 100m)
            .Select(o => o.Id + ":" + o.Amount.ToString("0"));

        foreach (string name in names)
        {
            Console.WriteLine("hit " + name);
        }

        int calls = 0;
        IEnumerable<Order> q = orders.Where(o =>
        {
            calls++;
            return o.Amount > 100m;
        });
        Console.WriteLine("查询建好后 calls = " + calls);

        foreach (Order o in q)
        {
        }
        Console.WriteLine("枚举一次后 calls = " + calls);

        foreach (Order o in q)
        {
        }
        Console.WriteLine("再枚举一次后 calls = " + calls);
    }
}
```

```text
4.IsEven() = True
7.IsEven() = False
hit B:220
hit C:150
查询建好后 calls = 0
枚举一次后 calls = 3
再枚举一次后 calls = 6
```
:::

拆开看三条规则。

**`this` 修饰符。** 它只写在静态方法的第一个参数前，告诉编译器「这个方法可以写成 `x.IsEven()`」。`IsEven` 本身还是静态方法，还是只收一个 `int`。`4.IsEven()` 在编译期直接被改写成 `IntExtensions.IsEven(4)`，生成的 IL 里没有任何特殊的扩展调用指令。

**必须是静态类里的静态方法。** 扩展方法不属于任何实例，内部没有实例 `this` 引用，能拿到的只有第一个参数。

**只能访问公开成员。** 它写在目标类型外面，私有字段和私有方法对它全都不可见。扩展方法是挂在外部的工具方法，不是类的内部成员。

## 边界：扩展方法做不到什么

- **不能访问私有成员。** 编译出来的就是一个普通静态方法调用，目标类型的私有成员对它不可见。
- **不能重写实例方法。** 实例方法永远优先。类型上已经有 `Speak()`，你再写一个 `Speak(this Dog)`，调用点永远选实例方法，编译器连警告都不给。
- **不能加字段，传统写法也不能加属性。** `this` 参数这套语法只能扩展方法，不能给类型加实例字段或属性（C# 14 新增的 `extension` 块语法支持了扩展属性，但依然不能加实例字段）。
- **可以为 `null` 调用。** `s.IsNullOrEmpty()` 这种写法能成立，是因为调用扩展方法时不会先解引用 `s`，只是把可能为 `null` 的引用当参数传进去。这既能用来写空安全工具，也会带来困惑：`s` 为 `null` 时调用扩展方法不会在调用点直接崩，会不会抛异常全看方法体内部怎么写。

::: pitfall 实例方法永远赢
```csharp
public class Dog
{
    public string Speak() { return "实例方法"; }
}

public static class Speaker
{
    public static string Speak(this Dog d) { return "扩展方法"; }
}
```

`new Dog().Speak()` 输出 `实例方法`。扩展方法被完全忽略，没有警告。

这条规则保护了库作者。升级一个库，对方新加一个实例方法，不会让你项目里同名的扩展方法突然抢走调用。代价是你在扩展方法里加的「补丁」可能永远不生效，你以为覆盖了，实际根本没跑进去。
:::

## 语法糖：把 `using System.Linq` 打开

上面 `MyLinq` 里手写的 `Where` 和 `Select`，标准库已经替你写好了。它们都在 `System.Linq.Enumerable` 里，签名一模一样，还附带了几十个现成的兄弟算子。

::: sugar 同一个查询，换成 System.Linq
```csharp
using System;
using System.Collections.Generic;
using System.Linq;

// ... Order 类与数据不变

Console.WriteLine("=== 方法语法 ===");
var methodForm = orders
    .Where(o => o.Amount > 100m)
    .OrderByDescending(o => o.Amount)
    .Select(o => o.Id);
Console.WriteLine(string.Join(",", methodForm));

Console.WriteLine("=== 延迟与立即 ===");
int calls = 0;
IEnumerable<Order> q = orders.Where(o =>
{
    calls++;
    return o.Amount > 100m;
});
Console.WriteLine("建好查询后 calls = " + calls);
int total = q.Count();
Console.WriteLine("Count() 之后 calls = " + calls + "，结果 " + total);
int total2 = q.Count();
Console.WriteLine("再 Count() 一次 calls = " + calls + "，结果 " + total2);

Console.WriteLine("=== Where+Take 与 OrderBy+Take ===");
var filtered = orders.Where(o => o.Amount > 100m).Take(2).Select(o => o.Id);
var sorted = orders.OrderByDescending(o => o.Amount).Take(2).Select(o => o.Id);
Console.WriteLine("Where 后 Take(2): " + string.Join(",", filtered));
Console.WriteLine("OrderBy 后 Take(2): " + string.Join(",", sorted));

Console.WriteLine("=== 每次枚举都重新执行 ===");
int runs = 0;
IEnumerable<string> lazy = orders.Select(o => { runs++; return o.Id; });
Console.WriteLine("First() = " + lazy.First() + "，runs = " + runs);
foreach (string id in lazy) { }
Console.WriteLine("foreach 之后 runs = " + runs);

Console.WriteLine("=== Any 短路 ===");
int probes = 0;
bool hasBig = orders.Any(o => { probes++; return o.Amount > 250m; });
Console.WriteLine("hasBig = " + hasBig + "，probes = " + probes);
```
:::

把 `Order` 类和那四个订单补上，装进一个完整程序跑，输出是这样：

```text
=== 方法语法 ===
D,B,C
=== 延迟与立即 ===
建好查询后 calls = 0
Count() 之后 calls = 4，结果 3
再 Count() 一次 calls = 8，结果 3
=== Where+Take 与 OrderBy+Take ===
Where 后 Take(2): B,C
OrderBy 后 Take(2): D,B
=== 每次枚举都重新执行 ===
First() = A，runs = 1
foreach 之后 runs = 5
=== Any 短路 ===
hasBig = True，probes = 4
```

（数据是 A=80、B=220、C=150、D=300。`probes = 4` 说明 `Any` 查到第四个才停。）对照裸机版本，一行 `using System.Linq;` 省掉了整个 `MyLinq` 静态类里的 `Where` 和 `Select`。手写排序、计数、截断和短路检查的循环也一并消失，调用点只剩按顺序拼起来的算子链。

::: deep 一行链式调用编译成什么
编译器把这条链式调用改写成了一层套一层的静态方法调用。这相当于把前一步返回的序列，直接当成第一个参数传给下一个静态方法。`orders.Where(...).Select(...)` 展开后就是这样：

```csharp
// 近似还原：编译器实际生成的调用
IEnumerable<Order> filtered = Enumerable.Where(orders, o => o.Amount > 100m);
IEnumerable<string> names = Enumerable.Select(filtered, o => o.Id);
```

完整写成一行：

```csharp
IEnumerable<string> names = Enumerable.Select(
    Enumerable.Where(orders, o => o.Amount > 100m),
    o => o.Id);
```

括号从里往外读，先 `Where` 再 `Select`。每个算子收一个序列，返回一个新序列，进出类型一样，所以能一直往后点。

**LINQ 就是一组扩展方法。** 没有编译器黑魔法，也没有特殊指令。`System.Linq.Enumerable` 里就是几十个静态方法，延迟算子的原理和你上面用 `yield return` 手写的 `Where` 一样。
:::

## 查询语法：另一种写法，同一种结果

```csharp
var queryForm =
    from o in orders
    where o.Amount > 100m
    orderby o.Amount descending
    select o.Id;
```

它和上面那段方法语法输出完全相同（`D,B,C`），编译后也是同一串调用：

```csharp
var queryForm = orders
    .Where(o => o.Amount > 100m)
    .OrderByDescending(o => o.Amount)
    .Select(o => o.Id);
```

`from ... where ... select` 是编译器改写的糖，每个子句对应一个方法调用。两者选哪个，只看可读性：

| 情况 | 更适合 |
| --- | --- |
| 简单的 `Where` + `Select` | 方法语法，短 |
| `join` 两张表 | 查询语法，`join` 关键字比 `Join` 加四个 lambda 清楚 |
| `let` 引入中间变量 | 查询语法，方法语法要写成嵌套的 `Select` |
| 多个 `from`（笛卡尔积或展开） | 查询语法 |
| 需要 `OrderBy` 之后再 `ThenBy` | 方法语法，链式更直观 |

## 延迟执行：建查询不等于跑查询

`Where` 和 `Select` 都用了 `yield return`（第 14 章）。所以它们的方法体在第一次 `MoveNext` 之前一行都不执行。

`calls = 0` 就是证据。查询对象已经建好，但 `predicate` 一次都没跑；直到 `foreach` 开始推进，三个元素才跑了三次。再枚举一次又跑三次，因为每次枚举都从头重跑一遍。

立即执行的算子相反，调用那一刻就会把整个序列跑完：

| 类型 | 算子 | 什么时候执行 |
| --- | --- | --- |
| 延迟 | `Where`、`Select`、`OrderBy`、`Take`、`Skip`、`Distinct`、`GroupBy` | 被枚举时 |
| 立即 | `ToList`、`ToArray`、`Count`、`First`、`Any`、`Sum`、`Max` | 调用时 |

`Count()` 最容易踩坑，它是立即算子。数据源是 `List<T>` 这类实现了 `ICollection<T>` 的集合时，它直接读 `Count` 属性，耗时 O(1)。换成 `Where` 返回的迭代器，没有这个捷径，只能从头数一遍。上面 `calls` 从 4 涨到 8，就是两次 `Count()` 各跑了整条链一遍。名字只差一对括号，开销差了一个数量级。

## `IEnumerable<T>` 与 `IQueryable<T>`

`IEnumerable<T>` 在内存里跑，`IQueryable<T>` 把表达式树翻译成远端查询。

`IEnumerable<T>` 收的是编译好的委托，`Where` 内部直接执行 `if (predicate(item))`。`IQueryable<T>` 收的是表达式树（[第 20 章](/guide/20-lambda)），EF Core 遍历这棵树拼出 SQL。同样一句 `Where(o => o.Amount > 100)`，在数组上是内存过滤，在 `DbSet` 上就变成了 `WHERE Amount > 100`。

所以在 EF Core 里，`ToList()` 之前延迟的不只是查询执行，还有「最终翻译成哪条 SQL」这个决定。

## 三个坑

::: pitfall 在循环里反复 `Count()`
```csharp
IEnumerable<Order> big = orders.Where(o => o.Amount > 0);
for (int i = 0; i < big.Count(); i++)
{
    Process(big.ElementAt(i));
}
```

`big` 是个迭代器，没有 `Count` 属性可用。每次进循环，`Count()` 都要从头数一遍，`ElementAt(i)` 又要从头走到第 `i` 个。一千个元素就是五十万次移动，实际复杂度 O(n²)，写出来却长得像 O(n)。

集合有 `Count` 属性就用属性，需要按索引取就先 `ToList()` 一次。单纯遍历直接用 `foreach`，别拿下标硬模拟。
:::

::: pitfall `Where` 里捕获会变的状态
```csharp
decimal threshold = 100m;
IEnumerable<Order> big = orders.Where(o => o.Amount > threshold);

threshold = 1000m;              // 查询还没执行
foreach (Order o in big) { }    // 用的是 1000
```

延迟执行意味着 `threshold` 在枚举时才被读。中间改了它，查询结果就跟着变。这类 bug 在「先建查询、后改配置」的代码里很常见。

要固定条件，在建立查询时就把值算出来：`decimal t = threshold;` 然后用 `t`。
:::

::: pitfall `OrderBy` 后的 `Take` 与 `Where` 后的 `Take`
```csharp
var a = orders.Where(o => o.Amount > 100m).Take(2);          // B, C
var b = orders.OrderByDescending(o => o.Amount).Take(2);     // D, B
```

`Take(2)` 只负责「取前两个」，前两个是谁，取决于它前面那一棒。过滤后取，是「符合条件的前两个」；排序后取，是「最大的两个」。

顺序写错，结果不会报错，只会错得很安静。读链式调用时，从右往左问一句：`Take` 拿到的序列，此刻是什么顺序？
:::

## 收束

LINQ 好用，靠的是**组合**。每个算子只干一件事，收一个序列、还一个序列，类型不变，所以能无限往后接。你手写的 `Where` 和标准库的 `Where` 原理完全一样，标准库只是帮你把几十个常用算子都写全了。

扩展方法是这套组合的粘合剂，它让你把静态方法写成链式调用，运行时语义一点没变。

::: recap

- 扩展方法是静态方法加第一个参数上的 `this`，编译期改写成 `静态类.方法(接收者)`。
- 它不能访问私有成员，不能覆盖实例方法，不能加字段（传统 `this` 写法也不能做成属性），可以为 `null` 调用。
- LINQ 就是一组扩展方法；`a.Where(...).Select(...)` 编译成嵌套的静态调用。
- 查询语法是方法语法的改写糖，`join` / `let` / 多 `from` 时更好读。
- 延迟算子只建管线，`foreach` 或立即算子才跑；每次枚举都重新执行。
:::

## 练习

1. 给自己的 `MyLinq` 加一个 `Take<T>`，用 `yield return` 实现，验证它在取够元素后不再推进源序列。
2. 把本章的方法语法查询全部改写成查询语法，再改回来。找出哪一种写法在 `join` 场景下明显更清楚。
3. 写一个 `IEnumerable<int>` 的查询，在 `Where` 里打印当前元素。先 `Where(...).First()`，再 `Where(...).Count()`，观察各打印了几行，解释差别。
