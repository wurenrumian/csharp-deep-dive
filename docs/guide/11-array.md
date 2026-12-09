---
title: 11. 数组与边界
---

# 11. 数组与边界

上一章你还在纠结一个类该继承还是该组合。现在把镜头拉近，问一个更朴素的问题：一个班五个人的成绩，存在哪里。

直觉是写五个变量，`s1` 到 `s5`。然后教务处发来第六个学生。

## 问题

五个变量的问题不在啰嗦，在于**它们之间没有关系**。你没法用循环遍历它们，没法把「一班成绩」当作一个整体传给方法，也没法在运行时决定要存几个。

你需要的是一块内存，满足四件事：

1. 元素类型相同、大小相同，所以第 `i` 个元素的地址可以算出来：`基址 + i * 元素大小`。
2. 长度固定，长度本身也得记下来，否则没人知道边界在哪。
3. 分配和释放由运行时管理，不用你 `malloc` / `free`。
4. 一次分配，不是五次。

C# 里满足这四条的东西只有一个：数组。

## 裸机写法

```csharp
using System;

class Program
{
    static void Main()
    {
        int[] scores = new int[5];

        Console.WriteLine("Length = " + scores.Length);
        Console.WriteLine("scores[0] = " + scores[0]);

        scores[0] = 91;
        scores[1] = 78;
        scores[2] = 85;
        scores[3] = 66;
        scores[4] = 94;

        int sum = 0;
        for (int i = 0; i < scores.Length; i++)
        {
            sum = sum + scores[i];
        }

        Console.WriteLine("sum = " + sum);
        Console.WriteLine("avg = " + ((double)sum / scores.Length));
    }
}
```

```text
Length = 5
scores[0] = 0
sum = 414
avg = 82.8
```

第二行输出里，你还没赋值，`scores[0]` 就已经是 `0`。CLR 保证所有新分配的对象内存一律先清零。

### `new int[5]` 拆开看

这一行里有三件事，顺序不能乱：

- **`new`**：向 GC 堆一次性申请一块内存。64 位下，对象头占 16 字节（两个指针宽，存同步块索引和类型句柄，用来记锁和类型）。长度字段占 8 字节（一个指针宽），5 个 `int` 各占 4 字节共 20 字节。加起来 44 字节，按 8 字节对齐后是 48 字节，相当于 12 个 `int` 的空间。整块只分配一次，不是六次。
- **清零**：分配器返回的内存必须清零，否则你会读到上一个对象残留的引用，GC 直接崩。
- **写引用**：把堆上那块内存的地址写进 `scores`。`scores` 是 `Main` 栈帧里的一个 8 字节槽位（正好是一个 64 位内存地址的大小），装的是地址，不是数据。

所以「数组」实际包含两样东西，栈上那个 8 字节地址引用，和堆上那块带长度头的连续内存。

```text
栈                                堆
┌────────────────┐          ┌──────────────────────────────┐
│ scores         │          │ 同步块索引                    │
│ 0x0000_2f10 ───┼─────────▶│ 类型句柄 → System.Int32[]     │
└────────────────┘          │ 长度 = 5                      │
                            ├──────────────────────────────┤
                            │ [0] 91   偏移 0               │
                            │ [1] 78   偏移 4               │
                            │ [2] 85   偏移 8               │
                            │ [3] 66   偏移 12              │
                            │ [4] 94   偏移 16              │
                            └──────────────────────────────┘
```

内存连续，意味着 `scores[2]` 是从元素区起点偏移 8 字节（正好跳过两个 4 字节的 `int`）。对象开头还排着对象头和长度字段，所以它不等于对象基址加 8。下标从 0 开始也是这个原因，偏移量直接等于下标乘以元素大小，不用减一。

### `Length` 是属性，但不是一个普通属性

`Length` 定义在 `System.Array` 上，是个只读属性。按常理，访问属性是一次方法调用，`callvirt get_Length`，可能被优化进调用处（内联），也可能留着。

但普通一维数组（下标从 0 开始，CLR 叫**单维零基数组**）是个特例。编译器看到它的 `.Length`，会直接发一条取长度指令 `ldlen` 从长度头里取值。JIT 拿到这条指令就知道 `Length` 在循环里不变，只会读一次。只要能证明 `i` 落在这个范围里，它还会把每次 `scores[i]` 的边界检查**整条删掉**。

所以 `for (int i = 0; i < arr.Length; i++)` 在 C# 里是最快的写法之一。写成 `foreach` 也一样快，原因在后面。

### 越过边界会怎样

```csharp
using System;

class Program
{
    static void Main()
    {
        int[] scores = new int[5];
        try
        {
            scores[5] = 100;
        }
        catch (IndexOutOfRangeException ex)
        {
            Console.WriteLine(ex.GetType().FullName);
            Console.WriteLine(ex.Message);
        }
    }
}
```

```text
System.IndexOutOfRangeException
Index was outside the bounds of the array.
```

对长度为 5 的数组，`5` 已经越界了。每次通过 `scores[i]` 读写，CLR 都会拿长度头检查 `i` 是否落在 `[0, Length)` 内。除非 JIT 能证明 `i` 绝不越界，否则这条检查会一直保留。

反过来，如果去掉上面的 `try`，异常会一路上抛到 `Main` 之外，进程以非零退出码终止，控制台打出一堆调用栈。`scores[5]` 已经落在元素区后面，那里紧挨着的可能恰好是另一个对象。没有检查的话，你会静默改掉别人的数据，这个异常是最后一道防线。

### 长度是固定的

想加第六个元素，你只能换一块更大的内存，再把旧数据搬过去。

```csharp
using System;

class Program
{
    static void Main()
    {
        int[] scores = new int[5];
        scores[0] = 91;
        scores[1] = 78;
        scores[2] = 85;
        scores[3] = 66;
        scores[4] = 94;

        // 第 6 个成绩来了，旧数组装不下
        int[] bigger = new int[scores.Length + 1];
        Array.Copy(scores, bigger, scores.Length);
        bigger[5] = 100;
        scores = bigger;

        Console.WriteLine("new length = " + scores.Length);
        Console.WriteLine("last = " + scores[5]);
        Console.WriteLine("first = " + scores[0]);
    }
}
```

```text
new length = 6
last = 100
first = 91
```

`Array.Copy` 是运行时的内建方法，底层做整块内存搬移（类似 C 的 `memmove`）。它不用逐元素做边界检查，比手写 `for` 循环快得多，也能安全处理同一个数组里的重叠区间搬移。

这段代码能跑，但每加一个元素就分配一次、拷贝一次，代价太高。第 13 章你会把它写成 `Add`，改成装不下了才翻倍。**扩容固定是三步：分配新数组、拷贝旧数据、换引用**，集合类的复杂度都从这里长出来。

### 数组是引用类型

`int[]` 是引用类型，即使它的元素是值类型。

```csharp
using System;

class Program
{
    static void Main()
    {
        int[] a = new int[3];
        a[0] = 1;

        int[] b = a;
        b[0] = 99;
        Console.WriteLine("a[0] = " + a[0]);

        b = new int[3];
        b[0] = 7;
        Console.WriteLine("a[0] = " + a[0]);
        Console.WriteLine("b[0] = " + b[0]);
        Console.WriteLine("same object: " + object.ReferenceEquals(a, b));
    }
}
```

```text
a[0] = 99
a[0] = 99
b[0] = 7
same object: False
```

第一行输出 `99` 说明 `b = a` 复制的是地址，两个变量指向同一块堆内存。第三行输出 `99` 说明 `b = new int[3]` 只是给 `b` 换了个地址，`a` 完全不知道。

这和 `int x = y` 的语义不同，也是初学最常见的 bug 来源：把数组传进方法，方法里改元素，调用方的数据跟着变。它既是特性（省一次拷贝），也是坑（你交出去的是地址，不是副本）。

### 多维与交错

C# 有两种「二维」：

```csharp
using System;

class Program
{
    static void Main()
    {
        // 多维数组：一块连续内存，CLR 知道它是 2 行 3 列
        int[,] grid = new int[2, 3];
        grid[1, 2] = 7;
        Console.WriteLine("grid.Length = " + grid.Length);
        Console.WriteLine("grid.GetLength(0) = " + grid.GetLength(0));
        Console.WriteLine("grid.GetLength(1) = " + grid.GetLength(1));
        Console.WriteLine("grid.Rank = " + grid.Rank);

        // 交错数组：数组的数组，每行是独立的一块
        int[][] jagged = new int[2][];
        jagged[0] = new int[3];
        jagged[1] = new int[5];
        jagged[1][4] = 9;

        Console.WriteLine("jagged.Length = " + jagged.Length);
        Console.WriteLine("jagged[1].Length = " + jagged[1].Length);
    }
}
```

```text
grid.Length = 6
grid.GetLength(0) = 2
grid.GetLength(1) = 3
grid.Rank = 2
jagged.Length = 2
jagged[1].Length = 5
```

| | `int[,]` | `int[][]` |
| --- | --- | --- |
| 内存 | 一块连续内存，行优先排列 | 1 个外层数组 + N 个内层数组 |
| 分配次数 | 1 次 | 1 + N 次 |
| 行长度 | 必须相同 | 每行可以不同 |
| 访问 | `grid[r, c]`，CLR 算 `r * 列数 + c` | `jagged[r][c]`，两次取值 |
| 数组元素 | `int` | `int[]` 引用 |

`grid.Length` 是 6（元素总数），`jagged.Length` 是 2（行数）。同样叫 `Length`，含义完全不同，因为多维数组在 CLR 里是单独的对象模型，它的「元素」是全部 6 个 `int`。

日常写代码几乎总是用交错数组。因为多维数组要求矩形，而现实数据很少是矩形；而且 `grid[r, c]` 的地址计算比 `jagged[r][c]` 多一次乘法，JIT 也很难为它消除边界检查。

### `foreach` 遍历数组

```csharp
int sum = 0;
foreach (int s in scores)
{
    sum = sum + s;
}
```

编译器不会为数组生成迭代器（`IEnumerator`，第 14 章讲）。数组是语言内置的特例：`foreach` 直接展开成按下标访问的 `for` 循环。

```csharp
// 编译器对 T[] 的近似展开（不是完整语义，但执行路径一致）
for (int i = 0; i < scores.Length; i++)
{
    int s = scores[i];
    sum = sum + s;
}
```

没有接口调用、堆分配和资源释放（`Dispose`），JIT 看到的就是它最擅长优化的循环。换成 `List<T>`，展开结果完全不同，第 14 章会看那 15 行代码到底长什么样。

`foreach` 的迭代变量是只读的，`foreach (int s in scores) { s = 1; }` 编译不过。它只是个局部副本，改它没有意义，编译器干脆禁止，省得你以为自己改了数组。

::: pitfall 数组协变：能编译，运行时炸
`string[]` 是 `object[]` 的子类型。这条规则叫数组协变（array covariance），它只在引用类型之间成立，而且是个历史遗留的设计决定。

```csharp
using System;

class Program
{
    static void Main()
    {
        string[] names = new string[3];
        names[0] = "Ada";

        // 编译通过：string[] 可以赋给 object[]
        object[] things = names;
        things[1] = "Grace";
        Console.WriteLine("names[1] = " + names[1]);

        try
        {
            things[2] = 42;
        }
        catch (ArrayTypeMismatchException ex)
        {
            Console.WriteLine(ex.GetType().Name);
            Console.WriteLine(ex.Message);
        }
    }
}
```

```text
names[1] = Grace
ArrayTypeMismatchException
Attempted to access an element as a type incompatible with the array.
```

静态类型是 `object[]`，所以 `things[2] = 42` 完全合法。但运行时那块内存的真实类型是 `string[]`，写元素指令 `stelem.ref` 会去查数组的类型句柄，发现 `int` 装不进 `string[]`，抛异常。

代价是：**每一次往 `object[]` 里写引用，运行时都得做一次类型检查**。数组协变要付这笔运行时检查的税，泛型集合没有这笔税（第 12 章）。至于 `List<object>` 慢，慢的是值类型的装箱和拆箱，跟协变无关。

正确的做法是别协变。需要「能装任何东西的数组」时，直接声明 `object[]`，不要从 `string[]` 转过去。
:::

::: recap
数组是唯一内建在运行时里的集合：一块连续内存、一个长度头、一次分配。它的全部能力来自「地址可以算」，它的全部限制也来自「长度不能变」。

判断一个集合类型值不值得用，看三件事：元素住哪、扩容怎么搬、越界怎么报。数组的答案是：住在连续块里、不扩容、抛 `IndexOutOfRangeException`。

后面几章要写的 `MyList<T>` 和 `Stack<T>` 都不神秘，都是在数组外面包一层，替你把「扩容」和「搬移」做掉。`IEnumerable<T>` 则是给它们统一遍历方式的接口。
:::

## 练习

1. 把 `scores` 的扩容改成一次加 5 个位置（`scores.Length + 5`），观察 `Array.Copy` 的参数有没有变化。再想想：如果每次只加 1 个，加 1000 个元素总共搬移多少次？
2. 写一个 `int[,]` 的 3×3 矩阵，用两层 `for` 打印成方形；再改成 `int[][]`，让第二行有 5 列。哪种写法让你更难受，为什么？
3. 把协变那段代码里的 `string[]` 换成 `int[]`，试试能不能赋给 `object[]`。编译器的报错说明了什么？
