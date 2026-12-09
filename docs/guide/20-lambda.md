---
title: 20. lambda 与闭包
---

# 20. lambda 与闭包

[第 15 章](/guide/15-delegate)你写过一个排序器，比较规则用委托传进去。当时为了让「两个数相减」这件事能被传递，你得先在类上声明一个方法：

```csharp
static int CompareAscending(int a, int b)
{
    return a - b;
}
```

然后写 `new Comparison(Program.CompareAscending)`。一行减法，五行脚手架。更麻烦的是，方法一旦写在外面，就只能访问类成员，想顺手用一下外层的局部变量，根本拿不到。

lambda 就是为了解决这两件事。

## 问题

委托签名只约束参数和返回值，不管逻辑从哪来。每次要传一段临时逻辑，你都得先给它起名字、找地方放。像 `CompareAscendingByAmountThenId` 这种一次性的名字，写起来费劲，读起来也碍眼。

最顺手的做法是**在需要的地方就地写一小段代码，当成值传出去**。它只在这里用一次，不需要名字，但需要能看见外层的局部变量，因为逻辑往往依赖当时的上下文。

## 裸机写法：第 15 章的三行

::: bare 命名方法加委托构造
```csharp
static int CompareAscending(int a, int b)
{
    return a - b;
}

// 调用点
Comparison<int> cmp = new Comparison<int>(CompareAscending);
```

`Comparison<int>` 是标准库里的委托类型，签名是「两个 `int` 进，一个 `int` 出」。第 15 章那个自定义的 `Comparison` 就是它的手写版。
:::

匿名方法（C# 2）是第一次压缩：不用起名，不用另找地方，但 `delegate` 关键字和参数类型还在。

```csharp
Comparison<int> cmp = delegate (int a, int b) { return a - b; };
```

lambda（C# 3）把剩下的也省了。

::: sugar 匿名方法与 lambda
```csharp
// 匿名方法：省了名字，没省关键字和参数类型
Comparison<int> anon = delegate (int a, int b) { return a - b; };

// lambda：参数类型由委托签名推断
Comparison<int> lam = (a, b) => a - b;
```
:::

裸机写法、匿名方法、lambda 三种写法效果相同。对比裸机版本，lambda 把外面的具名方法声明、`delegate` 关键字、参数类型 `int`、`return` 和花括号全都省掉了，只留参数名和算式。

`(a, b) => a - b` 读作「给两个参数，返回它们的差」。`=>` 右边是单个表达式时，结果直接作为返回值；右边是花括号时，里面写多条语句。`x => x * 2` 叫表达式 lambda，`x => { return x * 2; }` 叫语句 lambda，生成的委托一样。一行能说完的映射用表达式 lambda，需要局部变量、`if` 或 `try` 时用语句 lambda。

## 完整跑一遍

```csharp title="Program.cs"
using System;
using System.Collections.Generic;
using System.Linq.Expressions;

class Program
{
    static int CompareAsc(int a, int b)
    {
        return a - b;
    }

    static int Square(int x)
    {
        return x * x;
    }

    static Comparison<int> MakeAscRule()
    {
        return (a, b) => a - b;
    }

    static void Main()
    {
        Comparison<int> v1 = new Comparison<int>(Program.CompareAsc);
        Comparison<int> v2 = delegate (int a, int b) { return a - b; };
        Comparison<int> v3 = (a, b) => a - b;

        Console.WriteLine("v1 = " + v1(7, 3) + ", v2 = " + v2(7, 3) + ", v3 = " + v3(7, 3));
        Console.WriteLine("v2.Method.Name = " + v2.Method.Name);
        Console.WriteLine("v3.Method.Name = " + v3.Method.Name);
        Console.WriteLine("两次取到的委托是同一个对象: " + object.ReferenceEquals(MakeAscRule(), MakeAscRule()));

        int x = 1;
        Action readA = () => Console.WriteLine("  a 看到 " + x);
        Action readB = () => Console.WriteLine("  b 看到 " + x);
        x = 2;
        readA();
        readB();

        int counter = 0;
        Action inc = () => counter++;
        inc();
        inc();
        inc();
        Console.WriteLine("counter = " + counter);

        List<Action> forActions = new List<Action>();
        for (int i = 0; i < 3; i++)
        {
            forActions.Add(() => Console.Write(i + " "));
        }
        Console.WriteLine("for 循环的打印结果:");
        for (int k = 0; k < forActions.Count; k++)
        {
            forActions[k]();
        }
        Console.WriteLine();

        List<Action> eachActions = new List<Action>();
        foreach (int i in new int[] { 0, 1, 2 })
        {
            eachActions.Add(() => Console.Write(i + " "));
        }
        Console.WriteLine("foreach 循环的打印结果:");
        for (int k = 0; k < eachActions.Count; k++)
        {
            eachActions[k]();
        }
        Console.WriteLine();

        Func<int, int> f = Program.Square;
        Predicate<int> isEven = n => n % 2 == 0;
        Action<string> log = text => Console.WriteLine("[log] " + text);
        Console.WriteLine("f(6) = " + f(6));
        Console.WriteLine("isEven(6) = " + isEven(6));
        log("ok");

        Expression<Func<int, int>> e = n => n + 1;
        Console.WriteLine("e = " + e);
        Console.WriteLine("e.Body = " + e.Body);
        Console.WriteLine("e.Body.NodeType = " + e.Body.NodeType);
        BinaryExpression add = (BinaryExpression)e.Body;
        Console.WriteLine("left = " + add.Left + ", right = " + add.Right);
        Console.WriteLine("compiled(41) = " + e.Compile()(41));
    }
}
```

```text
v1 = 4, v2 = 4, v3 = 4
v2.Method.Name = <Main>b__3_0
v3.Method.Name = <Main>b__3_1
两次取到的委托是同一个对象: True
  a 看到 2
  b 看到 2
counter = 3
for 循环的打印结果:
3 3 3 
foreach 循环的打印结果:
0 1 2 
f(6) = 36
isEven(6) = True
[log] ok
e = n => (n + 1)
e.Body = (n + 1)
e.Body.NodeType = Add
left = n, right = 1
compiled(41) = 42
```

## 深挖一层：编译器补了什么

`v2.Method.Name` 和 `v3.Method.Name` 已经把底牌亮出来了：`<Main>b__3_0`、`<Main>b__3_1`。编译器把 lambda 体搬进了自动生成的私有方法，名字由外层方法名加 `b__` 和序号拼成，签名和委托的 `Invoke` 一致。尖括号的意思和自动属性的隐藏字段一样，提醒你这个名字属于编译器，别去依赖它。

::: deep 没有捕获时：静态方法加缓存
没有捕获任何外部变量时，编译器相当于替你生成了一个私有方法和一个静态缓存字段。`MakeAscRule()` 每次调用都返回 `(a, b) => a - b`，但输出显示两次拿到的是**同一个对象**，就是因为委托在第一次创建后被缓存在静态字段里：

```csharp
// 近似还原
private static Comparison<int> <>9__0_0;

private static int <MakeAscRule>b__0_0(int a, int b)
{
    return a - b;
}

private static Comparison<int> MakeAscRule()
{
    if (<>9__0_0 == null)
    {
        <>9__0_0 = new Comparison<int>(<MakeAscRule>b__0_0);
    }
    return <>9__0_0;
}
```

没有捕获的 lambda 只在首次用到时分配一次，之后直接复用。真正每次都会触发堆分配的，是**有捕获**的 lambda。
:::

::: deep 有捕获时：显示类
一旦 lambda 用到了外层的局部变量，编译器就会替你生成一个隐藏类（叫显示类，display class）。它把这些局部变量搬成字段，把 lambda 变成实例方法。`inc` 捕获了 `counter`，`readA` 和 `readB` 捕获了 `x`。局部变量活不过方法返回，但 lambda 可能在方法返回后才被调用，所以必须把它们搬到堆上。下面相当于编译器生成出来的类：

```csharp
// 近似还原。真实类名是 <>c__DisplayClass3_0
private sealed class DisplayClass3
{
    public int counter;          // 原来的局部变量搬到这里

    public void Increment()      // 原来的 lambda 体搬到这里
    {
        this.counter = this.counter + 1;
    }
}
```

`Main` 里的那几行，变成：

```csharp
// 近似还原
DisplayClass3 display = new DisplayClass3();
display.counter = 0;
Action inc = new Action(display.Increment);

inc();
inc();
inc();
Console.WriteLine("counter = " + display.counter);
```

对照一下就清楚了：`counter` 已经不在栈上，而是变成了堆上对象的字段。`inc` 是一个绑在 `display` 实例上的委托，它的目标对象（`Target`）指向 `display`。**捕获，就是把局部变量提升成隐藏类的字段，把 lambda 变成它的实例方法。**
:::

## 捕获的是变量，不是值

`readA` 和 `readB` 在 `x = 2` 之前定义，输出却都是 2。如果捕获的是当时那份值，它们应该看到 1。

答案就在刚才的还原代码里。两个 lambda 编译成了同一个显示类实例上的方法，`x` 是这个实例的字段。`x = 2` 会被改写成 `display.x = 2`，lambda 里读的也是 `display.x`。**没有快照副本，只有一个共享的槽。**

很多看起来像 bug 的行为都出在这儿。写 `int total = 0;` 和 `() => total += 10`，再把 `total` 改成 100，调用 lambda 得到的是 110。它读的是调用时共享槽里的 100，不是创建 lambda 时的 0。把 `total` 换成引用对象也一样，捕获的是引用本身，lambda 看到的是对象当前的状态。

## `for` 与 `foreach` 的差别

```csharp
List<Action> actions = new List<Action>();
for (int i = 0; i < 3; i++)
{
    actions.Add(() => Console.Write(i + " "));
}
```

打印 `3 3 3`。因为 `i` 只有一个变量槽，循环结束时它是 3，三个 lambda 读的是同一个槽。

`while` 一样，只要变量声明在循环外面：

```csharp
int j = 0;
while (j < 3)
{
    actions.Add(() => Console.Write(j + " "));
    j++;
}
```

同样打印 `3 3 3`。关键在于变量有几个：循环体跑了三次，循环变量自始至终只有一个。

`foreach` 从 C# 5 起不一样了：

```csharp
foreach (int i in new int[] { 0, 1, 2 })
{
    actions.Add(() => Console.Write(i + " "));
}
```

打印 `0 1 2`。规范改成每轮迭代创建一个新的迭代变量，对应的显示类也每轮一个。C# 5 之前这个例子打印 `2 2 2`，这个改动就是为了消灭这类 bug。

想修 `for` 循环，就在循环体里声明一个副本：

```csharp
for (int i = 0; i < 3; i++)
{
    int copy = i;
    actions.Add(() => Console.Write(copy + " "));
}
```

`copy` 的作用域是循环体，每轮都是一个新变量，三个 lambda 各捕获一个。

## 标准库的三个家族与方法组

`Action` 没有返回值，`Func` 最后一个类型参数是返回值，`Predicate<T>` 固定返回 `bool`。它们在第 15 章已经出现过，lambda 只是让赋值变短：`Func<int, int> f = Program.Square;` 是方法组转换，`Predicate<int> isEven = n => n % 2 == 0;` 是 lambda。

方法组转换还是在构造委托对象，只是省掉了 `new`。从 C# 11 起，静态方法组转换也会被编译器缓存复用，但实例方法组每次转换依然会分配新的委托对象。

## 表达式树：从代码变成数据

同样一个 `n => n + 1`，左边声明的类型不同，编译结果完全不同：

```csharp
Func<int, int> f = n => n + 1;                  // 一个委托，指向一段 IL
Expression<Func<int, int>> e = n => n + 1;      // 一棵树，描述这段代码
```

`e` 是一棵表达式树（expression tree），不能直接调用，它把代码拆成了可遍历的对象图。输出里 `e.Body` 是 `(n + 1)`，`NodeType` 是 `Add`，`left` 是 `n`，`right` 是 `1`，对应加号节点、参数节点和常量节点。

这就是 LINQ to SQL 和 EF Core 能把 C# 翻译成 SQL 的全部原因。`IQueryable<T>` 上的 `Where(x => x.Age > 18)` 拿到的是表达式树，框架遍历节点就能拼出 `WHERE Age > 18`。如果参数是 `Func<T, bool>`，框架只拿到一段编译好的 IL，看不见里面的结构，只能把整张表拉进内存再过滤。

表达式树也有边界：它只能描述表达式，写不了 `for`、`try` 和赋值语句。想在内存里执行它，得先调 `Compile()` 转回委托，转完之后也就没法再翻译成 SQL 了。

## 三个坑

::: pitfall 闭包把对象的寿命拉长
```csharp
public void Subscribe(Feed feed)
{
    int seen = 0;
    feed.OnItem += item => seen++;
}
```

这个 lambda 捕获了 `seen`，编译器生成了一个显示类实例。事件持有委托，委托持有显示类，只要 `feed` 还活着，`seen` 就活在堆上。要是把 `int` 换成 `byte[]` 缓冲区、`DbContext` 或图片这类大对象，整条引用链都别想被 GC 回收。

事件订阅是重灾区。订阅方已经不用了，发布方还活着，回调继续跑，捕获的对象就一直挂在内存里。第 16 章那条「退订要先存委托字段」的规矩，另一半原因就在这里。
:::

::: pitfall 多个线程改同一个捕获变量
```csharp
int count = 0;
Parallel.For(0, 1000, i => count++);
Console.WriteLine(count);   // 通常小于 1000
```

`count++` 不是原子操作，它分读、加、写三步。线程池里的多个线程同时跑，后写的会覆盖先写的。

闭包把这个问题藏得很深：`count` 挪进了显示类，写起来像局部变量，实际是多线程共享的字段。并发代码里，要么用 `Interlocked.Increment`，要么让每个任务算自己的局部结果再合并。
:::

::: pitfall 循环里创建闭包，每次都在分配
```csharp
for (int i = 0; i < 100000; i++)
{
    handlers.Add(() => Process(i));
}
```

`for` 循环共享一个显示类，显示类只分配一次，但每轮对 lambda 求值依然会创建一个新的委托对象，十万次循环就是十万个委托。`foreach` 更贵，每轮一个新迭代变量，显示类也要每轮新建，一次迭代触发两次堆分配。

热路径上，不捕获外部变量的 lambda 会被编译器缓存；一旦捕获，分配就躲不掉。排查开销要看它有没有在循环里反复新建捕获环境，而不是笼统地怪 lambda 慢。
:::

## 收束

lambda 是「方法 + 捕获环境」的简写。方法体被搬进编译器生成的私有方法；被捕获的局部变量被搬进堆上的显示类，lambda 变成它的实例方法。

所以 lambda 从来不是免费的。没有捕获时，首次用到会分配一个委托并缓存复用。有捕获时，会多出一个堆上的显示类对象，还会把被捕获变量的生命周期拉长到委托被回收为止。

::: recap

- 委托 → 匿名方法 → lambda，省掉的是名字、`delegate` 关键字和参数类型，签名约束一直没变。
- 编译器把 lambda 体变成 `<Main>b__0` 这样的私有方法；无捕获时委托被缓存，有捕获时生成显示类。
- 捕获的是变量槽，不是值；`for` 和 `while` 共用一个槽，`foreach` 从 C# 5 起每轮新建。
- `Expression<T>` 是数据结构，`Func<T>` 是委托；前者能翻译成 SQL，后者不能。
- 闭包把变量的生命周期从「方法返回」延长到「委托被回收」。
:::

## 练习

1. 把 `for` 循环那个例子改成 `foreach`，再用 `int copy = i;` 修好 `for` 版本。两次输出都要对。
2. 写一个 `Func<int>` 工厂，让两次调用返回的 lambda 分别捕获不同的变量，验证它们互不影响。再加一个 `static` 方法版本的 lambda，用 `ReferenceEquals` 看它是否被缓存。
3. 把 `Expression<Func<int, int>> e = n => n + 1;` 换成 `x => x * 2 + 1`，打印整棵树的结构。想想 EF Core 怎么把这棵树变成 SQL 的 `WHERE` 子句。
