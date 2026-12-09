---
title: 24. 可空性与 ?. ??
---

# 24. 可空性与 ?. ??

`NullReferenceException` 是 C# 里代价最高的异常。修它其实不难，堆栈第一行就指着出事的地方。贵在它炸得太晚：编译能过、测试能过，上线三天某个字段头一次为空，请求链直接崩在 `order.Customer.Name` 上。

根源在类型系统的沉默。`null` 表达的是「这里可能没有值」，可在这门语言的前十七年里，所有引用类型对此一字不提。`string` 既能装正常字符串，也能装 `null`，能不能为空全靠命名、注释和口口相传。

## 问题

```csharp
static int Length(string text)
{
    return text.Length;
}
```

签名只写了 `string`，类型系统并没有禁止 `null`，调用方自然可能把 `null` 传进来。编译器不管里面装了什么，于是雷就留到了运行时。

C# 8 引入了可空引用类型（nullable reference types），让同一段签名能把意图说清楚：

```csharp
static int Length(string? text)
```

问号加在类型上，等于立了一份契约：**这个参数允许传 `null` 进来，方法内部必须先判空再用。** 反过来，不带问号的 `string` 就是在告诉调用方「别传 `null`」。

## 裸机写法：`if` 和 `HasValue`

::: bare 手动挡
```csharp
static int LengthOrZero(string text)
{
    if (text == null)
    {
        return 0;
    }
    return text.Length;
}

int? maybe = 5;
int x = maybe.HasValue ? maybe.Value : 0;
```
:::

第一段是每个 C# 程序员写过一万次的空检查。第二段是值类型的可空版本：`Nullable<int>` 是一个结构体，`HasValue` 告诉你里面有没有值，`Value` 取出来，没有就抛 `InvalidOperationException`。

## 语法糖：`?.` 与 `??`

::: sugar 同一件事
```csharp
static int LengthOrZero(string? text)
{
    return text?.Length ?? 0;
}

int? maybe = 5;
int x = maybe ?? 0;
```
:::

对比裸机写法，`text?.Length ?? 0` 一行省掉了整个 `if (text == null)` 判空分支，`maybe ?? 0` 省掉了 `.HasValue` 判断和 `.Value` 取值。`?.` 叫空条件运算符（null-conditional），`??` 叫空合并运算符（null-coalescing）。

## 完整跑一遍

```csharp title="Program.cs"
using System;
using System.Reflection;

class Holder
{
    public string? Maybe = null;
    public string Always = "";
}

class Program
{
    static string? GetName()
    {
        return null;
    }

    static string Fallback()
    {
        Console.WriteLine("  Fallback 被调用");
        return "默认值";
    }

    static void Main()
    {
        FieldInfo[] fields = typeof(Holder).GetFields();
        for (int i = 0; i < fields.Length; i++)
        {
            Console.WriteLine(fields[i].Name + " 的 FieldType = " + fields[i].FieldType.FullName);
        }

        int? maybe = 5;
        int? empty = null;
        Console.WriteLine("typeof(int?).Name = " + typeof(int?).Name);
        Console.WriteLine("maybe.HasValue = " + maybe.HasValue + "，maybe.Value = " + maybe.Value);
        Console.WriteLine("empty.HasValue = " + empty.HasValue);

        object boxed = maybe;
        Console.WriteLine("装箱后 boxed.GetType().Name = " + boxed.GetType().Name);

        string? name = null;
        Console.WriteLine("name?.Length ?? 0 = " + (name?.Length ?? 0));

        string? a = "alice";
        string? b = null;
        Console.WriteLine("a ?? Fallback() = " + (a ?? Fallback()));
        Console.WriteLine("b ?? Fallback() = " + (b ?? Fallback()));

        string? cache = null;
        cache ??= "第一次算出来的值";
        Console.WriteLine("第一次: " + cache);
        cache ??= "不该覆盖";
        Console.WriteLine("第二次: " + cache);

        string? input = GetName();
        string safe = input!;
        try
        {
            Console.WriteLine(safe.Length);
        }
        catch (NullReferenceException)
        {
            Console.WriteLine("! 之后，运行时照样 NullReferenceException");
        }
    }
}
```

```text
Maybe 的 FieldType = System.String
Always 的 FieldType = System.String
typeof(int?).Name = Nullable`1
maybe.HasValue = True，maybe.Value = 5
empty.HasValue = False
装箱后 boxed.GetType().Name = Int32
name?.Length ?? 0 = 0
a ?? Fallback() = alice
  Fallback 被调用
b ?? Fallback() = 默认值
第一次: 第一次算出来的值
第二次: 第一次算出来的值
! 之后，运行时照样 NullReferenceException
```

## 深挖一层：`string?` 和 `int?` 是两种东西

::: deep 引用类型的可空：只存在于编译期
编译器没给 `string?` 造新类型，只是在元数据里贴了张标签（`NullableAttribute`）。运行时 `string?` 和 `string` 完全是同一个类型，没有额外对象或标记位。

反射输出就是证据：`Maybe` 和 `Always` 的 `FieldType` 都是 `System.String`。因为 CLR 根本不读这张标签，运行时不会多出空检查，反射、序列化和 ORM 看到的也还是 `string`。

这就是**运行时依然可能炸**的原因：外部数据或老代码一旦塞进 `null`，程序照崩不误。`#nullable enable` 和 `<Nullable>enable</Nullable>` 只是打开编译期警告。**`string?` 是编译器帮忙盯着的契约，不是运行时安全网。**
:::

::: deep 值类型的可空：`Nullable<T>` 有真实布局
值类型不一样。编译器把 `int?` 展开成真实的结构体 `System.Nullable<int>`，相当于在原值旁绑了一个 `bool` 标记位：

```csharp
public struct Nullable<T> where T : struct
{
    private bool hasValue;
    private T value;

    public bool HasValue { get { return this.hasValue; } }

    public T Value
    {
        get
        {
            if (!this.hasValue) { throw new InvalidOperationException("没有值"); }
            return this.value;
        }
    }
}
```

它占真实内存（`int?` 通常是 8 字节，`int` 是 4 字节），有真实的 `HasValue` 和 `Value`，反射也能直接看到 `Nullable`1`。

最反直觉的一幕在输出里：`int? maybe = 5; object boxed = maybe;` 之后，`boxed.GetType()` 是 `Int32`，不是 `Nullable<int>`。运行时给它定了专门的装箱规则：有值时拆掉包装，直接装里面的值；没值时直接得到 `null` 引用。所以堆上永远不会出现装箱后的 `Nullable<T>`。
:::

## 打开它：csproj 与警告等级

```xml
<PropertyGroup>
  <Nullable>enable</Nullable>
  <WarningsAsErrors>nullable</WarningsAsErrors>
</PropertyGroup>
```

既然引用类型的可空检查只在编译期起作用，项目里先得把开关打开。`<Nullable>enable</Nullable>` 会让整个项目进入可空检查，.NET 6 起的新项目模板默认开着。老项目打开时会冒出几百条警告，这很正常，它只是把原本藏着的空引用隐患全翻了出来。

但警告不会打断 `dotnet build`，看久了大家就会视而不见。想让团队真把可空契约当回事，就用 `<WarningsAsErrors>` 把可空警告升成编译错误。新项目建议一上来就开；老项目先收紧公共 API 边界，内部代码再分批清理。

## 编译器怎么流分析

编译器不仅看变量声明的类型，还跟踪**控制流**。

```csharp
string? name = GetName();
if (name != null)
{
    Console.WriteLine(name.Length);   // 这里编译器知道它不是 null
}
Console.WriteLine(name.Length);       // 这里不知道，警告
```

```text
warning CS8602: 解引用可能出现空引用。
```

在 `if` 里面，编译器把 `name` 的状态从「可能为 null」改成「一定不为 null」，这叫流分析（flow analysis）。出了 `if`，两个分支汇合，状态又变回「可能为 null」。

还有一类警告在赋值处：

```csharp
string name = GetName();   // GetName 返回 string?
```

```text
warning CS8600: 将 null 文本或可能的 null 值转换为不可为 null 类型。
```

一个 `!` 就能让这两条都闭嘴：

```csharp
string safe = input!;
```

`!` 叫原谅运算符（null-forgiving operator）。它只做一件事，**强行让编译器把「可能为 null」当成「一定非空」，运行时不加任何检查。** 你等于和编译器签了对赌协议，赌输了就是 `NullReferenceException`，上面 `safe.Length` 崩溃就是证据。

## `?.`、`??`、`??=` 的展开

```csharp
int length = name?.Length ?? 0;
```

编译器标出「可能为 null」之后，这三个运算符用来把判空分支写短。上面这行展开后相当于：

```csharp
int length;
if (name != null)
{
    length = name.Length;
}
else
{
    length = 0;
}
```

`a?.b?.c` 任何一环为 `null`，整个表达式就是 `null`，后面的 `.c` 不会执行。它**短路**，和 `&&` 一样。

`??` 展开成：

```csharp
string result = a;
if (result == null)
{
    result = Fallback();
}
```

左边不为 `null` 时，右边一行都不执行。输出里 `Fallback 被调用` 只出现一次，就是这个原因。

`??=` 是「为 null 才赋值」：

```csharp
cache ??= "第一次算出来的值";   // cache 是 null，赋值
cache ??= "不该覆盖";           // cache 不是 null，什么都不做
```

它常用于惰性初始化：字段为 `null` 就现在算，算完存起来。注意它和 `??` 一样是短路的，右边的表达式只在需要时才求值。

## `int?` 与 `string?` 的对照

| 问题 | `string?` | `int?` |
| --- | --- | --- |
| 运行时类型 | `System.String` | `System.Nullable<int>` |
| 有额外存储吗 | 没有 | 有，一个 bool 加一个值 |
| 有运行时检查吗 | 没有 | `Value` 会检查并抛异常 |
| 能放进 `HashSet` 吗 | 能 | 能，`Nullable<T>` 有值相等 |
| `== null` 合法吗 | 合法，就是比引用 | 合法，比较 `HasValue` |
| 装箱后是什么 | `null` 或 `string` | `null` 或内部值 |

混用时常会写出 `int? count = 0; if (count != null)` 或 `string? s = ""; if (s != null)` 这种多余判断。可空标注表达的是「设计上可能没有值」，给一个永远有值的变量加上 `?`，只会凭空多出一堆无意义的判空。

## API 边界上怎么用

既然运行时不会替你兜底，处理 `null` 到最后就是一个边界设计问题。原则可以压成一句：**入参尽量非空，出参把「可能没有」诚实地写进签名。**

| 场景 | 别这样写 | 这样写 |
| --- | --- | --- |
| 参数必填 | `void Save(Order? order)` 再在内部抛 | `void Save(Order order)`，让调用方在编译期处理 |
| 查找可能失败 | `Order Find(int id)` 返回 null | `bool TryFind(int id, out Order? order)` 或 `Order? Find(int id)` |
| 集合查询 | 找不到返回 `null` | 返回空集合 |
| 可选配置 | `string?` 加一堆默认值判断 | 重载或默认参数 |

`TryXxx` 和 `T?` 各有分工：调用方拿到值后还要接着往下算，用 `T?` 配 `if (x is null)`；调用方更关心成败分支，用 `TryXxx`。无论哪种，都比返回 `null` 让调用方自己猜强得多。

集合这一条尤其致命。让返回 `IEnumerable<T>` 的方法返回 `null`，等于逼着每个调用方在 `foreach` 前判空，漏一次就是线上事故。直接返回 `Array.Empty<T>()`（复用同一个静态空数组，几乎零成本）或空列表，调用方就能放心直接 `foreach`。

## 三个坑

::: pitfall `?.` 掩盖了「这里不该为 null」
```csharp
string? city = order?.Customer?.Address?.City;
```

一长串 `?.` 看起来安全，却把三种完全不同的故障压成了同一个 `null`：订单不存在、客户没填、地址没填。等业务需要区分「没填地址」和「查无此客户」时，上下文早丢光了。

更糟的是把 `?.` 当护身符。明明这个字段在对象建好后就绝不该为空，你顺手加了 `?.`，真出了 bug 也不会立刻暴露，而是变成静默的 `null` 一路溜到界面上显示成空白。**`?.` 只该用在「业务上确实允许缺失」的地方，不能用来掩盖「我懒得确认」。**
:::

::: pitfall `!` 用多了，整个项目的标注就失效
```csharp
string name = order.Customer!.Name!;
```

第一个 `!` 拍胸脯说「客户一定有」，第二个 `!` 说「名字一定有」。只要其中一句猜错了，程序照样在这里崩溃，而编译器早就因为你打了 `!` 放弃了拦截。

`!` 的合理用法很窄：刚做完断言但编译器推导不出来（比如 `Debug.Assert` 之后）、单元测试，以及对接老代码边界。每写一个 `!`，你都该说得出为什么这里一定非空。说不出来，就该补判空，而不是加感叹号。
:::

::: pitfall 集合返回 `null`
```csharp
public List<Order> FindOrders(int customerId)
{
    if (!this._cache.ContainsKey(customerId))
    {
        return null;   // 调用方忘了判空就炸
    }
    return this._cache[customerId];
}
```

调用方顺手写 `foreach (Order o in FindOrders(id))`，立刻炸空引用异常。治本的办法是让方法永远返回集合，别逼着所有调用方到处判空：

```csharp
return this._cache.TryGetValue(customerId, out List<Order> orders)
    ? orders
    : new List<Order>();
```

「查不到元素」用空集合表达，「系统状态异常」用异常表达，别混为一谈。
:::

## 收束

可空引用类型不靠运行时拦截，它**把「这里可能没有值」写进类型契约**。编译器先在编译期把漏判空的地方标出来，你再把 `null` 挡在 API 边界之外。注释会过期，签名不会，编译器会替你盯着每一处边界。

::: recap

- `string?` 是编译期注解，和 `string` 是同一个运行时类型，只多一条元数据。
- `int?` 是 `Nullable<T>`，有真实的 `HasValue` / `Value` 和真实的大小；装箱时包装会被拆掉。
- 流分析按控制流判断「这里是不是一定非空」，`!` 只是让编译器闭嘴，不加检查。
- `?.` 短路并传播 `null`；`??` 左边非空就不算右边；`??=` 只在为 null 时赋值。
- 入参尽量非空，出参用 `T?` 或 `TryXxx` 表达「可能没有」，集合永远不返回 `null`。
:::

## 练习

1. 把本章 `LengthOrZero` 的参数改成 `string`，在方法体第一行加 `ArgumentNullException.ThrowIfNull(text);`。想想这个检查和 `string?` 标注各自负责什么。
2. 写一个 `TryParseAge(string? input, out int age)`，用 `int.TryParse` 实现。调用方传入 `null`、空串、`"abc"`、`"42"`，四种情况都要有确定的结果。
3. 找一个你写过的、返回 `null` 表示「没找到」的方法，把它改成返回空集合或 `T?`。统计一下调用方要改几处。
