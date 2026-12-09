---
title: 12. 从 object 到泛型
---

# 12. 从 object 到泛型

上一章你给数组扩容写了一段 `new` 加 `Array.Copy`。现在需求变了一点：要一个栈，能压成绩、能压名字、能压订单。

`int[]` 装不下名字，`string[]` 装不下成绩。你不想为每种类型抄一份 `IntStack`、`StringStack`、`OrderStack`。

## 问题

C# 里普通类直接继承自 `object`，常见值类型装箱后也能当 `object` 用。想要一个能装任何东西的容器，最直接的做法就是让元素类型是 `object`。

2001 年 .NET 1.0 就是这么做的，`ArrayList`、`Hashtable`、`Stack` 全都是 `object` 做的。

它确实能用。代价藏在两个地方。

## 裸机写法：object 栈

```csharp
using System;

class ObjectStack
{
    private object[] _items;
    private int _count;

    public ObjectStack(int capacity)
    {
        _items = new object[capacity];
    }

    public void Push(object item)
    {
        _items[_count] = item;
        _count++;
    }

    public object Pop()
    {
        _count--;
        return _items[_count];
    }
}

class Program
{
    static void Main()
    {
        ObjectStack stack = new ObjectStack(1000);

        long before = GC.GetAllocatedBytesForCurrentThread();
        for (int i = 0; i < 1000; i++)
        {
            stack.Push(i);
        }
        long after = GC.GetAllocatedBytesForCurrentThread();
        Console.WriteLine("push 1000 ints: " + (after - before) + " bytes");
        Console.WriteLine("pop = " + (int)stack.Pop());
    }
}
```

```text
push 1000 ints: 24000 bytes
pop = 999
```

24000 除以 1000，正好每个 `int` 占 24 字节，是它原本 4 字节大小的 6 倍。

### 代价一：装箱

`Push(object item)` 的参数类型是 `object`。传进去的 `i` 是 `int`，只占 4 字节（一个 32 位整数的裸大小），既没有对象头也不在堆上。要凑出一个 `object` 引用，CLR 必须现场在堆上造一个对象。

```text
栈                       堆
┌───────────┐            ┌──────────────────────────┐
│ i = 42    │            │ 同步块索引 + 类型句柄     │
│ （4 字节） │            │ 值 42（4 字节 + 填充）    │
└───────────┘            └──────────────────────────┘
                                  ▲
                       _items[0] 指向这里
```

一次装箱就是一次堆分配加一次内存拷贝。这 24 字节里，同步块索引和类型句柄各占 8 字节（合起来两个指针宽，全是对象头）。真正的数据只有 4 字节（一个 `int`），再补 4 字节对齐填充。

`Pop()` 那一侧也没免费。`(int)stack.Pop()` 里的 `(int)` 叫**拆箱**（unboxing），要顺着地址检查类型句柄确实是 `Int32`，再把那 4 字节整数拷回栈上。它不分配新内存，但每次都要付一次运行时检查和拷贝的代价。

1000 次压栈就是 1000 次分配。堆上多出 24 KB 垃圾（原本存 1000 个 `int` 只要 4 KB，放大了 6 倍），GC 迟早要来收。

### 代价二：类型不安全

```csharp
using System;

// ObjectStack 就是上面那个类
class Program
{
    static void Main()
    {
        ObjectStack stack = new ObjectStack(4);

        stack.Push("三十");        // 编译通过：string 也是 object
        int a = (int)stack.Pop();  // 运行时炸
    }
}
```

```text
Unhandled exception. System.InvalidCastException: Unable to cast object of type 'System.String' to type 'System.Int32'.
```

编译器一声不吭，把错误拖到了运行期。报错还不在 `Push("三十")` 那一行，调用栈指向一个看起来完全正常的强转，真正的错误发生在几百行之前。

这两个代价是同一件事的两面。元素类型写成 `object`，类型信息一进容器就丢了，所以装进去要装箱，拿出来要检查。

## 换成泛型

现在把类型本身变成参数。

```csharp
using System;

class Stack<T>
{
    private T[] _items;
    private int _count;

    public Stack(int capacity)
    {
        _items = new T[capacity];
    }

    public void Push(T item)
    {
        _items[_count] = item;
        _count++;
    }

    public T Pop()
    {
        _count--;
        T top = _items[_count];
        _items[_count] = default(T);
        return top;
    }
}

class Program
{
    static void Main()
    {
        Stack<int> nums = new Stack<int>(1000);

        long before = GC.GetAllocatedBytesForCurrentThread();
        for (int i = 0; i < 1000; i++)
        {
            nums.Push(i);
        }
        long after = GC.GetAllocatedBytesForCurrentThread();
        Console.WriteLine("Stack<int> push 1000: " + (after - before) + " bytes");
        Console.WriteLine("pop = " + nums.Pop());

        Stack<string> words = new Stack<string>(2);
        words.Push("hello");
        words.Push("world");
        Console.WriteLine(words.Pop() + " " + words.Pop());
    }
}
```

```text
Stack<int> push 1000: 0 bytes
pop = 999
world hello
```

0 字节，一次额外堆分配都没有。

同一份源码，`Stack<int>` 里的 `_items` 是 `int[]`，写进去的就是 4 字节整数本身，没有对象头、类型句柄和额外的 GC 引用。`Stack<string>` 里的 `_items` 是 `string[]`，直接存引用，也不需要装箱。

类型安全也回来了。`nums.Push("二")` 现在根本编译不过：

```text
error CS1503: 参数 1: 无法从“string”转换为“int”
```

错误从运行期搬到了编译期。这是泛型最值钱的地方，**错得早**。

## 泛型不是模板

C++ 模板在编译期把每种类型展开成独立机器码，Java 泛型则在运行时把类型擦成 `Object`，存整数依然要装箱。C# 走**运行期具体化**（reification），编译器把泛型定义记进元数据，CLR 首次遇到具体类型时才按参数现场生成布局和机器码。64 位下引用类型都是 8 字节指针（一个地址宽），共享机器码，但类型句柄和静态字段独立，反射能区分类型参数。值类型则会按实际宽度单独生成代码和数组布局，所以 `List<int>` 和 `Stack<int>` 底层直接存连续的 4 字节整数，一个箱子都不用。

## 约束：告诉编译器 T 能做什么

在 `Stack<T>` 里，你对 `T` 一无所知。编译器只允许你用 `object` 的成员：`ToString`、`Equals`、`GetHashCode` 等。想调 `CompareTo`，或者想 `new T()`，它不认。

`where` 子句就是你给编译器的承诺。

```csharp
using System;

// T 必须是引用类型：允许和 null 比较
class Cache<T> where T : class
{
    public bool IsNull(T value) { return value == null; }
}

// T 必须是值类型：排除 null，允许 Nullable<T>
class Counter<T> where T : struct
{
    public T Zero() { return default(T); }
}

// T 必须有公共无参构造器：允许 new T()
class Factory<T> where T : new()
{
    public T Create() { return new T(); }
}

// T 必须能和自己比较：允许调 CompareTo
class Sorter<T> where T : IComparable<T>
{
    public bool IsLess(T a, T b) { return a.CompareTo(b) < 0; }
}
```

| 约束 | 解决什么 | 不加会怎样 |
| --- | --- | --- |
| `where T : class` | 允许 `== null`、`as`，默认值语义是 `null` | `T` 可能是 `int`，判空无意义 |
| `where T : struct` | 排除 `null`，允许 `Nullable<T>` | 不能把 `T` 放进 `Nullable<T>`，也排不掉 `null` |
| `where T : new()` | 允许 `new T()` | 编译器不知道 `T` 有没有无参构造器 |
| `where T : IComparable<T>` | 允许调 `CompareTo` | 编译器看不见这个方法 |

最后一条写的是 `IComparable<T>` 而不是 `IComparable`。这是第 9 章「用接口描述能力」的直接应用，接口在这里不做多态，只负责**给类型参数画能力边界**。

`struct` 和 `new()` 的区别容易混。`struct` 排除类，`new()` 不排除类但要求公共无参构造器。加了 `struct` 约束也能写 `new T()`，不过从 C# 10 起，如果该值类型定义了无参构造器，它会调用构造器，不再一律给全零。

## 泛型方法

类型参数不一定要挂在类上。

```csharp
using System;

class Program
{
    static T Max<T>(T a, T b) where T : IComparable<T>
    {
        if (a.CompareTo(b) > 0)
        {
            return a;
        }
        return b;
    }

    static void Main()
    {
        Console.WriteLine(Max(3, 7));
        Console.WriteLine(Max("apple", "banana"));
        Console.WriteLine(Max(2.5, 2.25));
    }
}
```

```text
7
banana
2.5
```

调用时类型是推出来的：`Max(3, 7)` 里的 `3` 是 `int`，所以 `T` 是 `int`。这个推导发生在编译期，不是运行期反射。写全了就是 `Max<int>(3, 7)`。

`string` 实现了 `IComparable<string>`，所以 `Max("apple", "banana")` 能编译。`object` 没实现这个接口，`Max(new object(), new object())` 在编译期就被约束挡掉了。

## 两个必须知道的坑

::: pitfall default(T) 是两种东西
`default(T)` 在值类型是零值，在引用类型是 `null`，两者的语义完全不同。

```csharp
using System;
using System.Collections.Generic;

class Program
{
    static T FindOrDefault<T>(T[] items, T target)
    {
        EqualityComparer<T> comparer = EqualityComparer<T>.Default;
        for (int i = 0; i < items.Length; i++)
        {
            if (comparer.Equals(items[i], target))
            {
                return items[i];
            }
        }
        return default(T);
    }

    static void Main()
    {
        int[] numbers = new int[] { 4, 8, 15 };
        Console.WriteLine(FindOrDefault(numbers, 8));
        Console.WriteLine(FindOrDefault(numbers, 99));
        Console.WriteLine(FindOrDefault(new string[] { "Ada" }, "Alan") == null);
    }
}
```

```text
8
0
True
```

`FindOrDefault(numbers, 99)` 返回 `0`，和「找到了，值是 0」完全无法区分。返回 `null` 的那个至少还能判断。

要让 API 表达「可能没有」，你得返回 `bool` 加 `out` 参数（第 5 章），或者等第 24 章的可空值类型。用 `default(T)` 当哨兵值（拿特殊返回值代表「没找到」），是很多 API 设计事故的起点。
:::

::: pitfall 泛型里不能用 ==
```csharp
static bool IsEmpty<T>(T value)
{
    return value == default(T);
}
```

```text
error CS0019: 运算符“==”无法应用于“T”和“T”类型的操作数
```

`==` 在 C# 里是可被重载的运算符，编译后对应一个静态方法。编译器不知道 `T` 有没有这个重载，所以一律拒绝。

无约束时，两个 `T` 之间根本不能用 `==`。加上 `where T : class` 后，两个 `T` 可以用 `==` 且能编译通过，但只按引用相等比较，不会走 `string` 那种按内容比的重载。所以第 13 章的 `Contains` 不能写 `_items[i] == item`，无约束编不过，加了 `class` 约束也会比错。

标准解法是 `EqualityComparer<T>.Default`。实现了 `IEquatable<T>` 的类型（如 `string` 和内置数值类型）会走它的 `Equals`。未实现该接口的值类型走 `ObjectEqualityComparer`，最终还是调 `Equals`，不是逐位比较。
:::

::: recap
泛型把「类型」本身变成了参数。写一次源码，编译器负责检查每一次使用，运行时负责生成每一个具体类型。

它买到的三样东西，按重要性排序：编译期的类型安全、值类型的零装箱、反射可见的类型信息。代价是 JIT 要为每种值类型参数（比如 `int`、`long`）单独生成一份代码，但这笔开销是一次性的，不会落在每次操作上。

判断该不该泛型，问一句：这段逻辑是不是「对任意类型都一样」，只是类型不同？如果是，泛型。如果逻辑本身依赖具体类型的行为，那是接口和虚方法的事，不是泛型。
:::

## 练习

1. 给 `Stack<T>` 加一个 `Peek()`，返回栈顶但不出栈。再想：栈空时该抛什么异常？
2. 写一个 `Swap<T>(ref T a, ref T b)`，交换两个变量。用 `int`、`string`、一个自己写的 `struct` 各调一次。
3. 把 `Max<T>` 改成 `Max<T>(T[] items)`，返回数组里的最大值。空数组时你打算抛异常还是返回 `default(T)`？两种都写一遍，比较调用方要付出的代价。
