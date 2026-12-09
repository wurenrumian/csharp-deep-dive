---
title: 14. foreach 的真相与迭代器
---

# 14. foreach 的真相与迭代器

第 13 章的 `MyList<T>` 只能用 `for` 循环加下标访问。试着写 `foreach (int x in list)`，编译器报 `error CS1579`：`foreach statement cannot operate on variables of type ... because it does not contain a public definition for 'GetEnumerator'`。C# 按形状找方法，不强制实现接口。

`foreach` 背后是一条固定协议：拿游标、推进、读当前值、最后释放。这一章先手写整条协议，再用语法糖把它包回去。

## 问题

`foreach` 只认三样东西：集合提供 `GetEnumerator()` 返回一个游标，游标提供 `MoveNext()` 推进并返回 `bool`，以及 `Current` 返回当前元素。C# 把这三个成员写成了两个接口：

```csharp
public interface IEnumerable<T>
{
    IEnumerator<T> GetEnumerator();
}

public interface IEnumerator<T> : IDisposable
{
    T Current { get; }
    bool MoveNext();
    void Reset();
}
```

`IEnumerator<T>` 还继承了非泛型的 `IEnumerator`，它的 `Current` 返回 `object`。两个接口的 `Current` 同名但返回类型不同，必须用接口名限定旧成员（显式接口实现），下面代码里的 `object IEnumerator.Current` 就是为此写的。

`IEnumerator<T>` 同时继承了 `IDisposable`。枚举器可能持有文件句柄、数据库游标或网络流，`foreach` 结束时必须释放它们。协议里带上 `Dispose`，就把资源释放的义务写进了类型。

`foreach` 按**形状**识别集合，不强制要求接口。只要类型上有公开的 `GetEnumerator()`，且返回值有 `bool MoveNext()` 和 `Current`，就能通过编译。实现接口是为了让其他接收 `IEnumerable<T>` 的方法也能用它。第 11 章数组的 `foreach` 不创建枚举器，正是编译器对数组做了特化。

## 裸机写法：手写枚举器

```csharp
using System;
using System.Collections;
using System.Collections.Generic;

class MyList<T> : IEnumerable<T>
{
    private T[] _items;
    private int _count;
    private int _version;

    public MyList()
    {
        _items = new T[4];
        _count = 0;
        _version = 0;
    }

    public void Add(T item)
    {
        if (_count == _items.Length)
        {
            T[] bigger = new T[_items.Length * 2];
            Array.Copy(_items, bigger, _count);
            _items = bigger;
        }
        _items[_count] = item;
        _count++;
        _version++;
    }

    public IEnumerator<T> GetEnumerator()
    {
        return new MyListEnumerator(this);
    }

    IEnumerator IEnumerable.GetEnumerator() { return GetEnumerator(); }

    private class MyListEnumerator : IEnumerator<T>
    {
        private MyList<T> _list;
        private int _index;
        private int _version;
        private T _current;

        public MyListEnumerator(MyList<T> list)
        {
            _list = list;
            _index = 0;
            _version = list._version;
            _current = default(T);
        }

        public T Current
        {
            get { return _current; }
        }

        object IEnumerator.Current { get { return _current; } }

        public bool MoveNext()
        {
            if (_version != _list._version)
            {
                throw new InvalidOperationException("集合在枚举期间被修改");
            }
            if (_index >= _list._count)
            {
                return false;
            }
            _current = _list._items[_index];
            _index++;
            return true;
        }

        public void Reset() { _index = 0; _current = default(T); }

        // 没有非托管资源，空实现
        public void Dispose() { }
    }
}

class Program
{
    static void Main()
    {
        MyList<int> list = new MyList<int>();
        list.Add(10);
        list.Add(20);
        list.Add(30);

        foreach (int x in list)
        {
            Console.WriteLine("value = " + x);
        }

        try
        {
            foreach (int x in list)
            {
                Console.WriteLine("walk " + x);
                if (x == 20)
                {
                    list.Add(40);
                }
            }
        }
        catch (InvalidOperationException ex)
        {
            Console.WriteLine("caught: " + ex.Message);
        }
    }
}
```

```text
value = 10
value = 20
value = 30
walk 10
walk 20
caught: 集合在枚举期间被修改
```

`MyListEnumerator` 是**嵌套类**，能直接访问 `_list._items` 和 `_list._count`，因为私有成员对嵌套类型可见。写成外部类的话，这些字段得放宽成 `internal`，为了一个实现细节破坏封装。

### `GetEnumerator()` 是工厂，不是遍历

它只有一句 `return new MyListEnumerator(this);`，只负责造一个新游标，本身不遍历任何元素。游标位置 `_index` 存在游标里，不在列表里，所以同一个集合可以同时跑多个枚举。调两次 `GetEnumerator()`，就拿到两个各自推进的游标：

```csharp
// list 就是上面那个 MyList<int>
IEnumerator<int> a = list.GetEnumerator();
IEnumerator<int> b = list.GetEnumerator();
a.MoveNext();                    // a 停在 10
b.MoveNext();
b.MoveNext();                    // b 停在 20
Console.WriteLine(a.Current + " " + b.Current);   // 10 20
```

嵌套 `foreach` 能正常工作也是同一个道理，内层循环拿到第二个游标，两层互不干扰。

### `foreach` 到底展开成什么

`foreach (int x in list) { Console.WriteLine(x); }` 展开后长这样：

```csharp
IEnumerator<int> e = list.GetEnumerator();
try
{
    while (e.MoveNext())
    {
        int x = e.Current;
        Console.WriteLine(x);
    }
}
finally
{
    if (e != null)
    {
        e.Dispose();
    }
}
```

调用顺序代码已经写明了，真正要看的是外面那层 `try / finally`。就算循环体中途抛异常或提前 `break`，`finally` 里的 `e.Dispose()` 照样执行。手写 `while` 循环忘了 `Dispose`，读文件的枚举器就会一直占着句柄，直到 GC 不知何时回收它。

### 版本检查

游标构造时记下列表当时的 `_version`，每次 `MoveNext()` 推进前先比对，一旦不一致就抛 `InvalidOperationException`。上面输出里打印完 `walk 20` 就炸了：遍历到 20 时 `Add(40)` 让 `_version` 加了 1，下一轮 `MoveNext()` 立刻发现。

没有这道检查，边遍历边改集合只会悄悄漏元素，第 13 章那个 `RemoveAt` 例子就是这样坏掉的。

## 然后是糖：`yield return`

同样的事，用 `yield return` 重写 `GetEnumerator()`：

```csharp
public IEnumerator<T> GetEnumerator()
{
    int version = _version;
    for (int i = 0; i < _count; i++)
    {
        if (version != _version)
        {
            throw new InvalidOperationException("集合在枚举期间被修改");
        }
        yield return _items[i];
    }
}
```

八行代码，那四十多行的 `MyListEnumerator` 全省了，行为一模一样：`foreach`、版本检查、`Dispose` 全都对得上。

编译器在背后把你刚手写的那套类原样生成了出来。

::: deep 编译器生成的类（近似还原）
`yield return` 方法会被改写成一个小型状态机，结构大致是这样：

```csharp
// 近似还原：真实的类名是 <GetEnumerator>d__0，字段名带尖括号
private class GetEnumeratorStateMachine : IEnumerator<T>, IEnumerable<T>
{
    private MyList<T> _owner;
    private int _state;      // 0 未开始/运行中，-1 结束
    private T _current;
    private int _i;          // 局部变量 i 提升为字段
    private int _version;    // 局部变量 version

    public T Current { get { return _current; } }
    public void Dispose() { }
    public void Reset() { throw new NotSupportedException(); }

    public bool MoveNext()
    {
        switch (_state)
        {
            case 0:
                if (_version != _owner._version)
                {
                    throw new InvalidOperationException("集合在枚举期间被修改");
                }
                if (_i >= _owner._count) { _state = -1; return false; }
                _current = _owner._items[_i];
                _i++;
                return true;
            default:
                return false;
        }
    }
}
```

对照你手写的 `MyListEnumerator`，`_index` 变成了 `_i`，`_version` 原样保留，多出来的 `_state` 记录上次停在哪。下一轮 `MoveNext` 按 `_state` 跳回上次 `yield return` 的下一行继续跑。

方法里的局部变量被提升成了状态机对象的字段，住在堆上，不在栈上。所以 `i` 和 `version` 在两次 `MoveNext` 之间不会销毁，`foreach` 下一轮才能接着上次的值往下走。
:::

## 延迟执行

用 `yield return` 写的方法，在第一次调用 `MoveNext` 之前，方法体一行都不会执行。

```csharp
using System;
using System.Collections.Generic;

class Program
{
    static IEnumerable<int> Countdown(int from)
    {
        while (from > 0)
        {
            Console.WriteLine("  [body] yield " + from);
            yield return from;
            from--;
        }
    }

    static void Main()
    {
        Console.WriteLine("before call");
        IEnumerable<int> seq = Countdown(3);
        Console.WriteLine("after call");
        foreach (int x in seq)
        {
            Console.WriteLine("  [main] got " + x);
        }
    }
}
```

```text
before call
after call
  [body] yield 3
  [main] got 3
  [body] yield 2
  [main] got 2
  [body] yield 1
  [main] got 1
```

`Countdown(3)` 返回时，`[body]` 一行都没打印。真正开始跑是在 `foreach` 里第一次 `MoveNext`，然后每次 `MoveNext` 前进一格，打印与取值交替出现。

这叫延迟执行（deferred execution）。同一个 `IEnumerable<T>` 被遍历两次，方法体就会从头跑两遍。把它当成算好的结果集放进循环里，就会出现反复查数据库这类问题。

第 21 章的 LINQ 全部建在这条机制上。`Where` 和 `Select` 调用时不执行任何计算，只返回一个包着上游迭代器的新对象，直到 `foreach` 或 `ToList()` 时才真正开始拉数据。

## 两个坑

::: pitfall try/catch 里不能 yield
```csharp
static IEnumerable<int> Broken()
{
    try
    {
        yield return 1;
    }
    catch (Exception) { }
}
```

编译器直接报错 `error CS1626: 无法在包含 catch 子句的 Try 块体中生成值`。`yield return` 要先退出方法、以后再从断点继续，而 `catch` 要求异常发生时当前栈帧还在栈上，两者互斥。`try/finally` 允许，因为编译器能把 `finally` 塞进正常结束和 `Dispose` 两条清理路径里，状态机放得下。
:::

::: pitfall 方法体被推迟了，参数没有
有人以为迭代器方法的参数要到第一次 `MoveNext` 才求值，这是错的。

参数表达式照常规在**调用那一刻**求值，被推迟的只是方法体本身。看带副作用的参数就清楚：

```csharp
static int SideEffect()
{
    Console.WriteLine("  参数表达式求值");
    return 3;
}

static IEnumerable<int> Echo(int n)
{
    Console.WriteLine("  方法体开始执行");
    for (int i = 0; i < n; i++)
    {
        yield return i;
    }
}
```

调用 `IEnumerable<int> seq = Echo(SideEffect());` 时，`参数表达式求值` 立刻打印；`方法体开始执行` 要等到第一次 `MoveNext`。

传进迭代器的值在调用瞬间就固定了，但方法体读它的时候可能已经很晚。如果这个值是一个可变对象的引用，中间被别人改了，你在枚举时会看到改后的内容。把拷贝写在迭代器方法体开头没用，因为第一次 `MoveNext` 之前方法体一行都不跑。要保证一致性，拷贝必须发生在调用方拿到迭代器之前。把外层写成普通方法，先拷贝再返回内部迭代器，或者干脆直接返回快照数组。
:::

::: recap
`foreach` 展开后是四步固定协议：拿游标、推进、读当前值、最后在 `finally` 里 `Dispose`。包上 `finally` 才能保证循环中途抛异常时资源照样释放。

`IEnumerable<T>` 是工厂，`IEnumerator<T>` 是游标。工厂可以造很多游标，所以同时进行的多次枚举互不干扰；游标有状态，同一时刻只能指着一个位置。

`yield return` 把游标那四十多行压缩成 8 行，代价是方法体被推迟执行。理解了这个推迟，你就理解了 LINQ 为什么「不立刻干活」。
:::

## 练习

1. 给 `MyList<T>` 加一个 `Reverse()` 方法，用 `yield return` 从后往前产出元素。注意：它不该修改列表本身。
2. 用 `yield return` 写一个 `Take<T>(IEnumerable<T> source, int count)`，只产出前 count 个元素。确认它是延迟执行的：调用它时不该有任何输出。
3. 把 `MyListEnumerator.Dispose()` 改成抛异常，看看循环体抛异常时 `Dispose` 有没有被调用。这能验证展开代码里那个 `finally` 是真的。
