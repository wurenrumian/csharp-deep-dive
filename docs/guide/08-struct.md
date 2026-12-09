---
title: 8. struct 与值语义
---

# 8. struct 与值语义

第 7 章结尾留了一句：`struct` 的属性返回副本。这一章回答为什么。

答案很简单，因为 `struct` 赋值就是复制，属性返回它就会复制一份。

## 问题

先看用 `class` 表示一个坐标点会付什么代价。

```csharp
class Point
{
    public int X;
    public int Y;
}
```

三个不舒服的地方，全是第 6 章留下的。

**第一，每次创建都要一次堆分配。** 十万个点就是十万个堆对象，全部要 GC 来收。

**第二，相等性不对。** 两个 `(1, 2)` 的 `Point`，`p1 == p2` 是 `False`，因为比的是地址。要修就得自己重写 `Equals` 和 `==`。

**第三，可以有 `null`。** 一个 `Point` 变量可能是「没有点」，但你画图的时候不需要这个概念，于是每个调用点都要多判一次空。

坐标、金额、ID 这类东西没有独立身份，两个都是 `(1, 2)` 的点就该被当成同一个东西。它们在语义上是值，没必要当成对象管理。

`struct` 就是为这类东西存在的。

## 裸机写法

```csharp title="Program.cs"
using System;

struct Point
{
    public int X;
    public int Y;

    public Point(int x, int y)
    {
        this.X = x;
        this.Y = y;
    }
}

class Program
{
    static void MoveByValue(Point p)
    {
        p.X = p.X + 100;
    }

    static void MoveByRef(ref Point p)
    {
        p.X = p.X + 100;
    }

    static void Main()
    {
        Point a = new Point(1, 2);
        Point b = a;                          // 复制整个结构体
        b.X = 99;
        Console.WriteLine(a.X + " " + b.X);   // 1 99

        MoveByValue(a);
        Console.WriteLine(a.X);               // 1，没变

        MoveByRef(ref a);
        Console.WriteLine(a.X);               // 101，变了
    }
}
```

```text
1 99
1
101
```

`b = a` 之后改 `b.X`，`a` 一点没动。`MoveByValue(a)` 把 `a` 复制了一份进去，改的也是副本。只有 `MoveByRef(ref a)` 改到了 `a` 本身。

这里的 `X` 和 `Y` 写成 `public` 字段，按第 7 章的标准是坏习惯。故意这么写，是为了让你直接看到「改的是哪一份」。等后面套上属性，复制语义带来的麻烦才会真正露出来。

## 逐行拆解

### 赋值就是逐字段复制

`Point b = a;` 会把 `a` 内存里的 8 个字节（两个 `int`）逐字节拷进 `b`。拷完之后，它们是两块独立的内存，互不相干。

`class` 的 `b = a` 搬的是一个地址，8 个字节，但搬完之后两个变量指向同一块内存。同样是 8 个字节的搬运，语义完全相反。这是 `struct` 和 `class` 最根本的分界线。

### 变量里就是数据本身

`class` 的变量存地址，对象在堆上。`struct` 的变量**直接就是数据**。

```text
class：变量 ---> 堆上的对象
struct：变量 == 数据
```

这条差别会传染到所有地方：

- 局部变量里的 `struct` 在栈上。
- 数组元素里的 `struct` 在数组内部，跟着数组一起在堆上。
- 另一个对象字段里的 `struct` 在那个对象内部。
- 另一个 `struct` 字段里的 `struct`，就在外层 `struct` 里面，一层套一层。

所以「`struct` 都在栈上」并不准确。**`struct` 没有独立的对象，它直接住在声明它的地方**。写 `new Point(1, 2)` 也不会在堆上产生对象，`new` 在这里只是调用构造器得到一个值。

### 默认值不是 null

`Point p;` 这样的局部变量在 C# 里不能直接读，编译器要求你先赋值。但如果它是字段，默认值就是全零，`X` 和 `Y` 都是 `0`。

全零的 `Point` 落在原点上，是一个合法的点。设计 `struct` 有个前提，**每个 `struct` 都必须有一个有意义的零值**，做不到就别用 `struct`。它也不能是 `null`，想要「可能没有的点」，得用第 24 章讲的 `Nullable<Point>`。

## struct 与 class 对照表

| | `class` | `struct` |
| --- | --- | --- |
| 存储位置 | 变量存地址，对象在堆上 | 变量里就是数据，跟着宿主走 |
| 赋值 | 复制地址，两个变量共享一个对象 | 逐字段复制，两份独立数据 |
| 默认值 | `null` | 全零 |
| 继承 | 可以继承别的类，也可以被继承 | 不能继承任何类型，也不能被继承 |
| 接口 | 可以实现 | 可以实现（实现本身不装箱，赋给接口变量时才装箱，泛型接口约束下调用不装箱，见第 12 章） |
| 能否为 `null` | 可以 | 不能（要用 `Nullable<Point>`） |
| 相等性 | 默认比地址 | 默认走 `ValueType.Equals`（纯简单值按位比，含引用字段则逐字段反射比） |

未实现自定义判等接口 `IEquatable<T>` 的 `struct` 会落到 `ValueType.Equals`。字段全是简单值时运行时按位比较，含引用字段时才走逐字段反射比较，慢就慢在这条路径上。真正需要判等的 `struct` 还是该自己重写 `Equals`，第 12 章讲泛型时还会提。

## 构造器：C# 10 改了规则

C# 10 之前，`struct` 不能有无参构造器。你写 `new Point()` 是合法的，但它不执行任何构造器，只是把内存清零。

C# 10 起允许写无参构造器了：

```csharp
struct Version10Point
{
    public int X;
    public int Y;

    public Version10Point()
    {
        this.X = 1;
        this.Y = 1;
    }
}
```

但 **`default(Point)` 永远不调用构造器**，只把内存清零。所以你的构造器不能假设自己一定执行过，字段也不能假设自己一定有非零值。

`struct` 里的字段初始化器（在字段声明处直接给初始值）也是 C# 10 起才允许的，并且要求你必须写一个显式构造器。版本差异记住一条就够，**老代码里的 `new Point()` 很可能只是在清零**。

## 参数传递也是复制

把 `struct` 传给方法，传的是副本。这一点和 `class` 一样，但后果相反。`class` 复制的是地址，被调方法改字段你能看到；`struct` 复制的是数据，被调方法改什么都没用。

`ref` 的意思是「别复制，把变量本身的地址给我」。加了 `ref`，`p` 和 `a` 就是同一块内存，`p.X` 的修改才能落到调用方。看方法签名就知道是复制还是共享，`Point p` 是复制，`ref Point p` 是共享，而 `class` 参数天生共享对象（复制的只是地址）。

## 装箱：struct 被搬到堆上

`struct` 是值类型，`object` 是引用类型。把一个 `struct` 赋给 `object` 时，运行时会在堆上新建一个对象，把 `struct` 的内容拷进去，再让 `object` 指向它。这叫**装箱**（boxing）。

```csharp
int n = 42;
object boxed = n;         // 装箱：堆上多了一个对象
int back = (int)boxed;    // 拆箱：把内容复制回来

Console.WriteLine(boxed);
Console.WriteLine(back);
```

```text
42
42
```

表面看什么都没发生，`boxed = n` 那一行却分配了一个堆对象。`int` 才 4 个字节，装箱后至少要多一个对象头，还多了一次 GC 负担。老代码里的 `ArrayList` 慢就是这个原因，它什么都收，十万个 `int` 进去就是十万个堆对象。第 12 章的泛型集合解决了这个问题，`List<int>` 内部直接是 `int` 数组，一个箱子都不用。

::: pitfall 看起来改了，其实没改

先看下面这段代码和它的输出。一共调了四次 `Increment()`，看起来每次都在加 1，跑出来却是 `1、1、1、2、0`——其中两次明明调了方法，数字却一动没动。

```csharp
using System;

interface IIncrementable
{
    void Increment();
}

struct Counter : IIncrementable
{
    public int Value;

    public void Increment()
    {
        this.Value = this.Value + 1;
    }
}

class Box
{
    private Counter _counter;

    public Box()
    {
        this._counter = new Counter();
    }

    public Counter Counter { get { return this._counter; } }   // 返回副本
}

class Program
{
    static void Main()
    {
        Counter[] counters = new Counter[1];

        counters[0].Increment();                 // 数组元素是变量，改的是真身
        Console.WriteLine(counters[0].Value);    // 1

        foreach (Counter item in counters)
        {
            item.Increment();                    // 改的是副本
        }
        Console.WriteLine(counters[0].Value);    // 还是 1

        Counter c = counters[0];
        IIncrementable boxed = c;                // 装箱：又复制了一份到堆上
        boxed.Increment();
        Console.WriteLine(c.Value);              // 还是 1
        Console.WriteLine(((Counter)boxed).Value);  // 2

        Box box = new Box();
        box.Counter.Increment();                 // 编译能过，改的是临时副本
        Console.WriteLine(box.Counter.Value);    // 还是 0
    }
}
```

```text
1
1
1
2
0
```

出现「以为改了、其实没改」，是因为 `struct` 一旦经过复制，你在副本上调方法改完就扔。上面四次「加 1」里，只有数组元素和堆上那个箱子改到了真身：

- **数组元素**能改，因为 `counters[0]` 是一个变量，是一个真实的内存位置。
- **`foreach` 变量**不能改，因为它每次迭代都是一个副本。改成 `for` 循环配下标就对了。
- **装箱后的对象**改的是堆上那份，原来的变量一点没动。
- **属性**返回的副本不能改，而且这里分两种情况，一好一坏：

```csharp
box.Counter.Value = 5;   // 编译错误
box.Counter.Increment(); // 编译通过，什么也没发生
```

```text
error CS1612: 无法修改“Box.Counter”的返回值，因为它不是变量
```

第一条错误是编译器在救你。直接给属性的返回值赋值，它知道你写的是临时副本，于是拒绝编译。

第二条就危险了。`Increment()` 是一个方法调用，编译器认为「方法调用总是合法的」，把这个临时副本当作 `this` 传进去，改完就扔。中间没有任何警告和异常，下一次读还是 `0`。

这类 bug 在生产代码里能活很久，因为它不崩、不报错，只是「有时候算出来的数不对」。

**只要一个 `struct` 是可变的，你就要在每一次赋值、传参、返回、放进集合时确认「这是副本还是真身」**。这个心智负担太重，工程上的结论很干脆，别写可变 `struct`。
:::

## 什么时候用 struct

判断清单，从上往下问：

1. **它在逻辑上是一个值吗？** 两个 `(1, 2)` 的点没有区别，两个 ID 相同的订单有区别。前者是值，后者是实体。
2. **它能接受一个「全零」的默认值吗？** 不能，就别用。
3. **它是不可变的吗？** 所有字段 `readonly`，方法只返回新值。满足这一条，上面那个坑就绕开了。
4. **它小吗？** 参考线是 16 字节，不是法律。`decimal` 一个就 16 字节，`Money` 通常是 24 字节起步，照样该是 `struct`。
5. **它需要继承和多态吗？** 需要就用 `class`。

反过来更要警惕，**不要为了「省一次堆分配」把一个大对象改成 `struct`**。一个 100 字节的 `struct` 在循环里传 10000 次，就是 1MB 的拷贝，比一次堆分配贵得多。

## readonly struct 与 in

C# 7.2 补了两个东西，专门用来收拾大 `struct` 的复制成本。

```csharp
readonly struct Money
{
    private readonly decimal _amount;
    private readonly string _currency;

    public Money(decimal amount, string currency)
    {
        this._amount = amount;
        this._currency = currency;
    }

    public decimal Amount { get { return this._amount; } }

    public Money Add(Money other)
    {
        return new Money(this._amount + other._amount, this._currency);
    }
}
```

`readonly struct` 要求所有实例字段都是 `readonly`，方法里也不能改 `this`。通过 `readonly` 字段或 `in` 参数调用成员时，编译器知道它不可变，就不会为了防修改偷偷复制一份（防御性拷贝）。第二个补充是 `in` 参数：

```csharp
static decimal Total(in Money a, in Money b)
{
    return a.Amount + b.Amount;
}
```

`in` 表示「按引用传，但我保证不改」。它省掉了复制，同时不让被调方法写进来。调用时 `in` 可以省略，写不写都行。

`struct` 的原始设计允许可变，所以才有前面那些坑。这两个特性是后来补上的，新手直接用 `readonly struct`，就能绕过这段历史。

## 收束

`struct` 是复制品，`class` 是共享品。

选错的代价往往不是编译错误，而是静默算出错误结果。你以为改了这个对象，实际改了一份马上被扔掉的副本。编译器只能拦住一部分。直接改属性返回值或 `foreach` 变量的字段，编译器会报错；但调用 `Increment()` 这类改状态的方法，以及装箱后的副本，它全都拦不住。

::: recap

- `struct` 的变量里就是数据本身，赋值、传参、返回都是逐字段复制。
- `class` 变量存地址，`struct` 没有独立对象，它住在声明它的地方。
- 可变 `struct` 在任何「拿到副本」的位置都会静默失效：`foreach` 变量、属性返回值、装箱后的对象。
- 用 `struct` 的判断顺序：是值吗、能接受全零吗、不可变吗、小吗、不需要继承吗。
- 大 `struct` 用 `readonly struct` 加 `in` 参数减少复制，这是 C# 7.2 的补充。
:::

## 练习

1. 把 `Counter` 的 `Value` 改成属性，只保留 `get`，然后给 `Counter` 加一个返回新 `Counter` 的 `Next()` 方法。把 `Main` 里那五个输出全部改写一遍，观察哪些错误消失了。
2. 写一个 `struct Money`（金额 + 币种），实现 `Add`。要求 `Add` 在币种不同时抛 `InvalidOperationException`，并且 `Money` 是不可变的。
3. 用 `class` 重写 `Counter`，跑同一个 `Main`。哪些输出变了？变的那几个，是不是恰好就是「你以为在改对象」的那几个？
