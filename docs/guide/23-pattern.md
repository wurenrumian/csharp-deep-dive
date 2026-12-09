---
title: 23. 模式匹配与 record
---

# 23. 模式匹配与 record

第 4 章那个 `switch` 只认常量，像 `case "add"`、`case "sub"`。它只能拿一个值去比对一串候选，匹配上再 `break`。

于是按类型分支的代码以前只能拆成三步：先 `if (shape is Circle)` 判断，再 `Circle c = (Circle)shape;` 强转，最后取字段。再加一个「半径大于 100」的条件，就得再嵌一层 `if`。更麻烦的在维护阶段，每新增一种形状，你都得回头翻遍所有 `if` 确认有没有漏补。

模式匹配把判断、强转、取值合成一个表达式。`record` 解决另一半麻烦——只用来装数据的类型，凭什么要手写四十行样板代码。

## 裸机写法：`switch` 语句

::: bare 第 4 章的 switch 语句
```csharp
static string DescribeStatement(Shape shape)
{
    switch (shape)
    {
        case Circle c when c.Radius > 100:
            return "大圆 r=" + c.Radius;
        case Circle c:
            return "圆 r=" + c.Radius;
        case Rect r:
            return "矩形 " + r.Width + "x" + r.Height;
        default:
            return "未知形状";
    }
}
```

每个 `case` 一条路，每个 `return` 一个出口，`default` 兜底。`when` 是守卫（guard），条件不满足时继续往下试下一个 `case`。
:::

::: sugar 同一件事，写成表达式
```csharp
static string DescribeExpression(Shape shape)
{
    return shape switch
    {
        Circle c when c.Radius > 100 => "大圆 r=" + c.Radius,
        Circle c => "圆 r=" + c.Radius,
        Rect r => "矩形 " + r.Width + "x" + r.Height,
        _ => "未知形状"
    };
}
```
:::

两个版本输出完全一样：

```text
圆 r=5 | 圆 r=5
大圆 r=200 | 大圆 r=200
矩形 3x4 | 矩形 3x4
```

对照上面的 `switch` 语句，表达式版本（C# 8）省掉了每个分支的 `case`、`return` 和 `default`，换成 `=>` 箭头和 `_` 丢弃模式，整个分支直接算出一个返回值。每个分支（arm）后面只能跟单个表达式，不需要 `break`，也不允许贯穿。它不改变运行时行为，只是把一段流程摊平了，读起来像一张「形状到结果」的对照表。

## 模式有哪几种

| 模式 | 写法 | 作用 |
| --- | --- | --- |
| 类型模式 | `Circle c` | 判断类型并绑定变量，替代 `is` 加显式强转 |
| 常量模式 | `0`、`"CN"`、`null` | 和常量比对 |
| 关系模式 | `> 100`、`>= 0 and < 100` | 比较大小 |
| 逻辑模式 | `and`、`or`、`not` | 组合上面的模式 |
| 属性模式 | `{ Amount: > 100 }` | 检查成员的值，可嵌套 |
| 位置模式 | `Point3(0, 0, _)` | 通过 `Deconstruct` 按位置拆开 |

`is` 也能用模式，而且不限于 `switch`：

```csharp
if (shape is Circle c) { Console.WriteLine(c.Radius); }   // 判断 + 取值
if (name is null) { }                                     // 常量模式
if (name is not null) { }                                 // 逻辑模式
```

`is not null` 比 `!= null` 更可靠，因为 `!=` 可能被类型重载，而 `is` 永远不会被重载。`is null` 只回答「是不是 null」这一件事。在 `switch` 语句和 `switch` 表达式的分支里，还可以加上 `when` 守卫，用来补足模式本身表达不了的条件，比如「半径大于 100 的圆」。

## 完整跑一遍

```csharp title="Program.cs"
using System;
using System.Collections.Generic;

abstract class Shape { }

class Circle : Shape
{
    public double Radius { get; init; }
}

class Rect : Shape
{
    public double Width { get; init; }
    public double Height { get; init; }
}

class Customer
{
    public string Country { get; init; } = "";
}

class Order
{
    public decimal Amount { get; init; }
    public Customer Customer { get; init; } = new Customer();
}

record Money(decimal Amount, string Currency);
record Bag(string Name, List<string> Tags);
record struct Point3(int X, int Y, int Z);

class PlainMoney
{
    public decimal Amount { get; init; }
    public string Currency { get; init; } = "";
}

class Program
{
    static string Grade(int score)
    {
        return score switch
        {
            >= 90 => "A",
            >= 60 and < 90 => "B",
            >= 0 and < 60 => "C",
            _ => "非法分数"
        };
    }

    static string Classify(object value)
    {
        return value switch
        {
            int n when n < 0 => "负数 " + n,
            int n => "非负整数 " + n,
            string s => "字符串 " + s,
            null => "null",
            _ => "其他"
        };
    }

    static string Axis(Point3 p)
    {
        return p switch
        {
            Point3(0, 0, 0) => "原点",
            Point3(0, 0, _) => "z 轴",
            Point3(0, _, 0) => "y 轴",
            _ => "空间中的点"
        };
    }

    static void Main()
    {
        Console.WriteLine("=== 关系模式与逻辑模式 ===");
        Console.WriteLine("95 -> " + Grade(95) + "，72 -> " + Grade(72));
        Console.WriteLine("30 -> " + Grade(30) + "，-1 -> " + Grade(-1));

        Console.WriteLine("=== 类型模式、守卫与 null ===");
        Console.WriteLine(Classify(-3));
        Console.WriteLine(Classify(7));
        Console.WriteLine(Classify(null));

        Console.WriteLine("=== 模式顺序 ===");
        Console.WriteLine("先写 > 100: " + (150 switch { > 100 => "大于 100", > 0 => "正数", _ => "其他" }));
        Console.WriteLine("先写 > 0:   " + (150 switch { > 0 => "正数", _ => "其他" }));

        Console.WriteLine("=== 属性模式 ===");
        Order big = new Order { Amount = 500m, Customer = new Customer { Country = "CN" } };
        Order small = new Order { Amount = 50m, Customer = new Customer { Country = "CN" } };
        Console.WriteLine("big 命中: " + (big is { Amount: > 100m, Customer.Country: "CN" }));
        Console.WriteLine("small 命中: " + (small is { Amount: > 100m, Customer.Country: "CN" }));

        Console.WriteLine("=== 位置模式 ===");
        Console.WriteLine(Axis(new Point3(0, 0, 9)));

        Console.WriteLine("=== record ===");
        Money m1 = new Money(10m, "CNY");
        Money m2 = new Money(10m, "CNY");
        Console.WriteLine(m1);
        Console.WriteLine("m1 == m2: " + (m1 == m2));
        Console.WriteLine("同一个哈希: " + (m1.GetHashCode() == m2.GetHashCode()));

        decimal amount;
        string currency;
        m1.Deconstruct(out amount, out currency);
        Console.WriteLine("解构: " + amount + " " + currency);
        Console.WriteLine("with: " + (m1 with { Amount = 20m }));
        Console.WriteLine("原对象没变: " + m1);

        Console.WriteLine("=== HashSet 里的值相等 ===");
        HashSet<Money> set = new HashSet<Money> { m1, m2 };
        HashSet<PlainMoney> plainSet = new HashSet<PlainMoney>
        {
            new PlainMoney { Amount = 10m, Currency = "CNY" },
            new PlainMoney { Amount = 10m, Currency = "CNY" }
        };
        Console.WriteLine("record 去重后 Count = " + set.Count);
        Console.WriteLine("普通 class 去重后 Count = " + plainSet.Count);

        Console.WriteLine("=== with 是浅拷贝 ===");
        Bag b1 = new Bag("日常", new List<string> { "书", "笔" });
        Bag b2 = b1 with { Name = "出差" };
        Console.WriteLine("b2.Name = " + b2.Name + "，b1.Name = " + b1.Name);
        Console.WriteLine("Tags 是同一个 List: " + object.ReferenceEquals(b1.Tags, b2.Tags));

        Console.WriteLine("=== record struct ===");
        Point3 p1 = new Point3(1, 2, 3);
        Point3 p2 = new Point3(1, 2, 3);
        Console.WriteLine("p1 == p2: " + (p1 == p2) + "，p1: " + p1);
    }
}
```

```text
=== 关系模式与逻辑模式 ===
95 -> A，72 -> B
30 -> C，-1 -> 非法分数
=== 类型模式、守卫与 null ===
负数 -3
非负整数 7
null
=== 模式顺序 ===
先写 > 100: 大于 100
先写 > 0:   正数
=== 属性模式 ===
big 命中: True
small 命中: False
=== 位置模式 ===
z 轴
=== record ===
Money { Amount = 10, Currency = CNY }
m1 == m2: True
同一个哈希: True
解构: 10 CNY
with: Money { Amount = 20, Currency = CNY }
原对象没变: Money { Amount = 10, Currency = CNY }
=== HashSet 里的值相等 ===
record 去重后 Count = 1
普通 class 去重后 Count = 2
=== with 是浅拷贝 ===
b2.Name = 出差，b1.Name = 日常
Tags 是同一个 List: True
=== record struct ===
p1 == p2: True，p1: Point3 { X = 1, Y = 2, Z = 3 }
```

## 深挖一层：`record` 替你写了什么

::: deep 一行声明展开成六件事
```csharp
public record Money(decimal Amount, string Currency);
```

写下这一行，编译器相当于替你生成了一个完整的 `class`，包揽了 `init` 属性、构造器、解构方法、`ToString`、按值比较的 `Equals` 和配套的 `GetHashCode`（下面代码简化了细节）：

```csharp
// 近似还原
public class Money : IEquatable<Money>
{
    public decimal Amount { get; init; }        // 1. 主构造器参数变成 init 属性
    public string Currency { get; init; }

    public Money(decimal Amount, string Currency)   // 2. 构造器
    {
        this.Amount = Amount;
        this.Currency = Currency;
    }

    public void Deconstruct(out decimal Amount, out string Currency)   // 3. 解构
    {
        Amount = this.Amount;
        Currency = this.Currency;
    }

    public override string ToString()           // 4. 可读的打印
    {
        return "Money { Amount = " + this.Amount + ", Currency = " + this.Currency + " }";
    }

    public bool Equals(Money other)             // 5. 值相等，按每个成员比较
    {
        return other != null
            && this.Amount == other.Amount
            && this.Currency == other.Currency;
    }

    public override int GetHashCode()           // 6. 值哈希，和 Equals 配套
    {
        return HashCode.Combine(this.Amount, this.Currency);
    }
}
```

`with` 相当于编译器在调用点生成的「复制再改属性」：先按成员浅拷贝出一个副本，再对副本执行 `init` 赋值。字段如果是引用类型，复制的依然是引用。

`record` 默认是引用类型，但编译器重载了 `==`，所以按值比较。`record struct`（C# 10）同样会自动生成值相等、`ToString` 和 `Deconstruct`，但它是值类型，不单独在堆上分配对象，赋值就是整体复制。
:::

## `record`、`class`、`struct` 怎么选

| 类型 | 语义 | 适合 | 不适合 |
| --- | --- | --- | --- |
| `class` | 引用，默认引用相等 | 有身份、有生命周期、会被修改的实体 | 当值用的数据（金额、坐标、DTO） |
| `record` | 引用，值相等 | 不可变数据、消息、事件、DTO | 需要按引用比较身份的实体 |
| `struct` | 值，整体复制 | 小、短命、无继承的值（坐标、范围） | 大对象、需要继承、频繁装箱 |
| `record struct` | 值，值相等 | 小值对象，且想要 `ToString` 和解构 | 同上 |

选哪种类型，先看有没有独立**身份**。两个 `Money` 金额和币种一样，就该算同一个值，用 `record`；两个用户就算名字、余额全一样，也还是两个独立实体，用 `class`。日志和序列化也很明显：DTO 用 `record`，打印出来直接就是可读的字段清单；用 `class` 得自己重写 `ToString`，每加一个字段还得记得回来补。

## 值相等与哈希

`HashSet<Money>` 里放两个值相同的实例，`Count` 是 1。容器先用 `GetHashCode` 找桶，再用 `Equals` 确认。两个方法都由 `record` 自动生成，值相同就视为同一个元素。

`PlainMoney` 没重写 `Equals`，继承的是 `object.Equals`，比的是内存地址，所以 `Count` 是 2。哈希容器有个铁律：相等的对象，哈希值也必须相等。手写值对象时如果只重写了 `Equals` 漏了 `GetHashCode`，两个相等的对象会落进不同的桶，永远碰不上面。`record` 一次性把这两个方法配套生成好，就是为了堵住这个漏洞。

## 三个坑

::: pitfall `with` 是浅拷贝
```csharp
Bag b1 = new Bag("日常", new List<string> { "书", "笔" });
Bag b2 = b1 with { Name = "出差" };
```

`b2.Tags` 和 `b1.Tags` 指向同一个 `List`。改 `b2.Tags` 会连带改 `b1`，输出里 `ReferenceEquals` 是 `True`。

`record` 只复制字段的值；字段是引用，复制的就是引用。要做到「深不可变」，成员本身也得是不可变类型，或者在 `with` 之后手动重建嵌套对象。这一条和第 8 章 struct 的「成员里有引用类型，复制只是复制引用」是同一个道理。
:::

::: pitfall 给 `record` 加可变属性，值相等就废了
```csharp
public record Money(decimal Amount, string Currency)
{
    public string Note { get; set; } = "";   // 可写
}
```

编译器生成的 `Equals` 和 `GetHashCode` 会把 `record` 里所有实例字段都算进去，`Note` 的隐藏字段也参与计算。一旦你把这个对象放进 `HashSet`，再回头改了 `Note`，它的哈希值就会变。对象还留在原来的桶里，`Contains` 却会按新哈希去别的桶找，从此再也找不回来。

`record` 的前提是不可变。需要可变状态就用 `class`；用了 `record`，就把成员都做成 `init`。
:::

::: pitfall 模式顺序决定结果
```csharp
int n = 150;
string a = n switch { > 100 => "大于 100", > 0 => "正数", _ => "其他" };   // 大于 100
```

把前两个分支调换，150 就会落进「正数」。两个模式都能匹配时，写在前面的先赢。

如果后面的模式**根本不可能**被命中，编译器会报 `CS8510: 该模式不可访问`。比如先写 `IComparable c`，再写 `int n`，因为 `int` 实现了 `IComparable`，后一个分支永远到不了。编译器能静态推导出来的会报错，纯靠业务语义判断的拦不住。写模式一律从最具体写到最宽泛，别反过来。
:::

## 收束

模式匹配把「判断类型、强转取值、按条件分支」合成了一个表达式，`record` 把整套值语义压成了一行声明。合在一起，数据的形状头一次能直白地写进代码里：字段、相等规则、打印格式、解构方式全收在一处。

这套组合已经很接近函数式语言里的代数数据类型。C# 没有原生的和类型（sum type），但给了够用的替代方案：用抽象基类表达「若干种之一」，用 `switch` 表达式按形状分支，用 `record` 表达不可变数据。下次看见一个只有构造器和一堆属性的类，先问问自己，它是不是一个忘了写成 `record` 的值对象。

::: recap

- `switch` 表达式是「把分支压成一个值」的写法，`_` 兜底，不允许贯穿。
- 类型模式同时判断和绑定；`is not null` 比 `!= null` 更可靠。
- 属性模式和位置模式分别按成员、按解构位置匹配，`when` 加额外守卫。
- `record` 生成主构造器、`init` 属性、值相等、`GetHashCode`、`ToString`、`Deconstruct`；`with` 是浅拷贝。
- 模式按顺序匹配，第一个胜出；不可达的 arm 由编译器报错。
:::

## 练习

1. 给 `Shape` 加一个 `Triangle`，只用 `switch` 表达式加一个 arm。再想想：如果 `Shape` 是别人的库，你改不了，这个写法还成立吗？
2. 写一个 `record Order(string Id, decimal Amount)`，用 `with` 生成一个改金额的副本，再用 `ReferenceEquals` 确认它是新对象。
3. 把一个 `record` 的某个属性改成 `set`，放进 `HashSet`，改完之后再 `Contains`，观察结果并解释。
