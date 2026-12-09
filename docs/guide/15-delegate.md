---
title: 15. 委托：方法也是值
---

# 15. 委托：方法也是值

上一章给 `MyList<T>` 写完 `GetEnumerator` 后，你看到 `foreach` 不过是在反复调用 `MoveNext`。到目前为止，方法都只能被调用，不能像变量一样传来传去。

现在换个需求：写一个排序方法，「怎么算大、怎么算小」由调用方决定。你能把 `int`、数组、对象当参数传进去，却没法把一个方法塞进参数列表。

## 问题

最直觉的写法是加一个开关：

```csharp
public static void Sort(int[] items, bool ascending)
{
    // 升序走一遍，降序走另一遍，或者用 if 反转比较结果
}
```

这个签名撑不过第三个需求。有人要按绝对值排，有人要按个位数排，有人要按字符串长度排。写排序方法的人不可能为每种规则都加一个 `bool`，也猜不到调用方以后还会要哪种规则。

你真正需要的是让 `Sort` 接收一个「比较两个数」的方法，排序时再调它。但 C# 的参数位置只能放**值**，放不下裸的方法。所以语言提供了一种专门存「方法引用」的类型，叫委托（delegate）。

## 裸机写法

```csharp
using System;

// 声明一个类型：它的实例代表"接受两个 int、返回 int"的方法
public delegate int Comparison(int a, int b);

public class Sorter
{
    public static void Sort(int[] items, Comparison cmp)
    {
        for (int i = 0; i < items.Length - 1; i++)
        {
            for (int j = 0; j < items.Length - 1 - i; j++)
            {
                // 规则由调用方决定：正数表示前一个应该排到后面
                if (cmp.Invoke(items[j], items[j + 1]) > 0)
                {
                    int tmp = items[j];
                    items[j] = items[j + 1];
                    items[j + 1] = tmp;
                }
            }
        }
    }
}

public class DescendingRule
{
    public int Compare(int a, int b)
    {
        return b - a;
    }
}

public class Program
{
    static int CompareAscending(int a, int b)
    {
        return a - b;
    }

    static void Print(int[] items)
    {
        for (int i = 0; i < items.Length; i++)
        {
            if (i > 0) { Console.Write(", "); }
            Console.Write(items[i]);
        }
        Console.WriteLine();
    }

    static void Main()
    {
        int[] numbers = new int[] { 5, 2, 9, 1, 7 };

        Comparison ascending = new Comparison(Program.CompareAscending);
        Sorter.Sort(numbers, ascending);
        Print(numbers);

        DescendingRule rule = new DescendingRule();
        Comparison descending = new Comparison(rule.Compare);
        Sorter.Sort(numbers, descending);
        Print(numbers);

        Console.WriteLine("ascending.Target == null: " + (ascending.Target == null));
        Console.WriteLine("descending.Target == null: " + (descending.Target == null));
        Console.WriteLine("ascending.Method.Name: " + ascending.Method.Name);
        Console.WriteLine("descending.Method.Name: " + descending.Method.Name);
        Console.WriteLine("descending.Target 就是 rule: " + object.ReferenceEquals(rule, descending.Target));
    }
}
```

```text
1, 2, 5, 7, 9
9, 7, 5, 2, 1
ascending.Target == null: True
descending.Target == null: False
ascending.Method.Name: CompareAscending
descending.Method.Name: Compare
descending.Target 就是 rule: True
```

`delegate int Comparison(int a, int b);` 声明的是一个**类型**，不是方法。只要某个方法「两个 `int` 进、一个 `int` 出」，就能装进 `Comparison` 里，方法名和参数名都不重要。这和接口很像，区别在于接口约束一个对象，委托约束单个方法签名。

`new Comparison(Program.CompareAscending)` 创建一个委托实例。括号里的 `CompareAscending` 后面没有 `()`，这里没有调用它，而是把方法本身交了出去。

`Sorter.Sort` 不知道 `cmp` 背后是谁，两两比较时直接调用它就行。冒泡排序写死在 `Sort` 里，比较规则由外面传入：传升序就升序，传降序就降序，传「按个位数比」也能照常工作。算法和规则就此拆开了。

`cmp.Invoke(items[j], items[j + 1])` 里的 `Invoke` 是每个委托类型自带的方法，签名和你声明的一模一样。编译器也允许你直接写 `cmp(items[j], items[j + 1])`，两者完全等价，后者是简写。

## 委托是对象

回头看上面最后五行输出：同样是 `Comparison`，`ascending.Target` 是 `null`，`descending.Target` 却指向了 `rule` 这个对象本身（`ReferenceEquals` 为 `True`），两者的 `Method.Name` 分别是 `CompareAscending` 和 `Compare`。因为委托是一个堆上的对象，里面至少装着这两个字段：

```text
    Main 的栈帧                        堆
 ┌────────────────┐          ┌──────────────────────────────┐
 │ ascending ─────┼─────────▶│ Comparison                   │
 └────────────────┘          │   Target : null              │
                             │   Method : CompareAscending  │
                             └──────────────────────────────┘
 ┌────────────────┐          ┌──────────────────────────────┐
 │ descending ────┼─────────▶│ Comparison                   │
 └────────────────┘          │   Target : ────────────┐     │
                             │   Method : Compare     │     │
                             └────────────────────────┼─────┘
                                                      ▼
                                          ┌────────────────────┐
                                          │ DescendingRule rule│
                                          └────────────────────┘
```

`Method` 记录调用哪个方法，`Target` 记录在哪个对象上调用。`CompareAscending` 是静态方法，没有 `this`，所以 `Target` 是 `null`；`rule.Compare` 是实例方法，必须带着接收者，所以 `Target` 指向 `rule`。

委托对 `Target` 持有强引用。一个对象只要还被某个委托攥着，就不会被 GC 回收，第 16 章的事件泄漏就埋在这里。

## 多播：一个委托，一串方法

委托还能串起来。`+=` 把两个委托合成一个新的，调用时按加入顺序依次执行：

```csharp
using System;

public delegate int Step(int x);

public class Program
{
    static int Double(int x)
    {
        Console.WriteLine("  Double(" + x + ") 执行，返回 " + (x * 2));
        return x * 2;
    }

    static int PlusOne(int x)
    {
        Console.WriteLine("  PlusOne(" + x + ") 执行，返回 " + (x + 1));
        return x + 1;
    }

    static void Main()
    {
        Step chain = new Step(Program.Double);
        chain += new Step(Program.PlusOne);

        int result = chain(3);
        Console.WriteLine("chain(3) 的返回值: " + result);

        Console.WriteLine("逐个取出调用:");
        Delegate[] parts = chain.GetInvocationList();
        for (int i = 0; i < parts.Length; i++)
        {
            Step one = (Step)parts[i];
            int value = one(10);
            Console.WriteLine("  第 " + i + " 个返回: " + value);
        }
    }
}
```

```text
  Double(3) 执行，返回 6
  PlusOne(3) 执行，返回 4
chain(3) 的返回值: 4
逐个取出调用:
  Double(10) 执行，返回 20
  第 0 个返回: 20
  PlusOne(10) 执行，返回 11
  第 1 个返回: 11
```

看前三行输出：`Double(3)` 返回 6，`PlusOne(3)` 返回 4，而 `chain(3)` 的结果只剩下最后一个 **4**。多播委托只保留最后一次调用的返回值，前面的全丢了。想拿到每一个返回值，就得调 `GetInvocationList()` 拆开，逐个调用。

只挂一个方法的单播委托没有这个问题。一旦用 `+=` 串起多个方法，写日志和改状态可以叠加，「算一个返回值」就会互相覆盖。所以下一节会看到的 `Action`（返回 `void`）适合多播，有返回值的 `Func` 通常只挂一个方法。

`+=` 看起来像原地修改，背后是 `Delegate.Combine` 造了一个新委托：

```csharp
// 近似还原，编译器把 += 翻译成这个
chain = (Step)Delegate.Combine(chain, new Step(Program.PlusOne));
```

委托是**不可变**的。`Delegate.Combine` 读出旧的调用列表，拼一个新的返回，原来的对象一个字节都没改。这直接带来两个线程安全上的好处：

1. 引用赋值是原子的。别的线程正在调用旧委托时，你把字段指向新委托，它手上的那次调用不受影响，不会读到半截列表。
2. 你在事件里 `+=` 一个新订阅者，已经在执行的那一轮回调不会突然多出一个。

如果是原地往数组里塞，这两条都不成立。C# 的设计者选了不可变，代价是每次订阅多一次分配。

## 标准库已经替你声明过了

`Comparison` 这种委托，标准库已经预先定义了一整套，省得你自己写 `delegate` 那一行：

```csharp
public delegate void Action();
public delegate void Action<T>(T obj);
public delegate TResult Func<TResult>();
public delegate TResult Func<T, TResult>(T arg);
public delegate bool Predicate<T>(T obj);
```

`Action` 返回 `void`，`Func` 的最后一个类型参数是返回值，`Predicate<T>` 固定返回 `bool`。下面这个加法就不用自己声明委托类型：

```csharp
using System;

public class Program
{
    static int Add(int a, int b)
    {
        return a + b;
    }

    static void Main()
    {
        Func<int, int, int> add = Program.Add;
        Console.WriteLine("add(2, 3) = " + add(2, 3));
    }
}
```

```text
add(2, 3) = 5
```

`Func<int, int, int> add = Program.Add;` 这一行没有 `new`。这叫方法组转换（method group conversion）：编译器看到左边是委托类型、右边是方法名，自动补上一个委托对象，生成的代码和 `new Func<int, int, int>(Program.Add)` 一模一样。

前面坚持写全，是为了让你先看见那个堆对象；从这里往后，直接省掉 `new` 就行。

## 坑

::: pitfall 多播里一个抛异常，后面的全不执行
```csharp
using System;

public delegate void Work();

public class Program
{
    static void First()
    {
        Console.WriteLine("First 执行，然后抛异常");
        throw new InvalidOperationException("First 挂了");
    }

    static void Second()
    {
        Console.WriteLine("Second 执行");
    }

    static void Main()
    {
        Work chain = new Work(Program.First);
        chain += new Work(Program.Second);

        try
        {
            chain();
        }
        catch (InvalidOperationException ex)
        {
            Console.WriteLine("捕获: " + ex.Message);
        }

        Console.WriteLine("Second 有没有执行，看上面输出。");
    }
}
```

```text
First 执行，然后抛异常
捕获: First 挂了
Second 有没有执行，看上面输出。
```

`Second` 没执行。多播委托就是按顺序逐个 `Invoke`，前面抛了异常，后面的就全停了。`Delegate.Combine` 不会替你加 `try/catch`，因为它不知道某个订阅者失败算不算致命。

如果你需要「一个失败不影响其他」，就得自己遍历 `GetInvocationList()`，在每个调用外面包 `try/catch`。这是框架代码（比如事件聚合器）会做的事，普通业务代码很少需要。
:::

::: pitfall `-=` 删的是"相等的那一个"
`-=` 按相等性删，不按位置删。两个委托相等的条件是 `Target` 和 `Method` 都相同。

```csharp
ProgressBar bar = new ProgressBar();
downloader.Progress += new Action<int>(bar.Show);
downloader.Progress -= new Action<int>(bar.Show);   // 能删掉，Target 和 Method 都对得上
```

匿名方法就没这么幸运：

```csharp
int total = 0;
downloader.Progress += delegate (int percent) { total += percent; };
downloader.Progress -= delegate (int percent) { total += percent; };   // 删不掉
```

两行匿名方法会各自编译成不同的隐藏方法，`Method` 本身就对不上。如果在不同作用域里各自捕获变量，闭包对象（`Target`）也不同。`-=` 找不到相等的那一个，你手上也没有第一个委托的引用，根本删不掉。

所以第 16 章要求，要退订就先把委托存进一个字段。事件订阅泄漏，一半栽在这个细节上。
:::

## 收束

::: recap
委托是实实在在的**类型**，定义了一个方法签名。它的实例住在堆上，里面装着一个 `Target` 引用和一个 `Method` 指针。

它把「调用」变成了可以传递、组合、存储的值：可以当参数传给 `Sort`，用 `+=` 串成一串，用字段存起来稍后调用。`Action`、`Func`、`Predicate<T>` 是标准库预先声明好的三个家族，省掉你自己写 `delegate` 那一行。

当一段逻辑的**时机**由你决定、**内容**由调用方决定，委托就是那个接口。下一章的事件在委托之上加了一层**访问控制**：注册权给外部，调用权留给自己，外部没法清空或冒充触发。
:::

## 练习

1. 把 `Sorter.Sort` 改成 `Sort(int[] items, Comparison cmp, bool descending)`，在内部用 `descending` 反转 `cmp` 的结果。跑一遍，再想想：这个签名和只传 `cmp` 相比，少了什么？
2. 给 `Sorter` 加一个 `SortByAbsoluteValue`，用 `Math.Abs` 比较。要求不改 `Sorter` 的任何一行代码，只传一个新的比较方法。
3. 写一个多播委托，挂三个方法，其中一个抛异常。用 `GetInvocationList()` 遍历，让异常被捕获后继续执行后面的方法，打印出三个方法各自的返回值。
