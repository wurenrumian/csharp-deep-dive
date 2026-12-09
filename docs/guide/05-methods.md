---
title: 5. 方法、参数与 ref/out
---

# 5. 方法、参数与 ref/out

上一章提到把循环抽成方法，用 `return` 退出。抽出去之后，参数到底是被复制了一份，还是和调用方共享同一块内存？搞不清这一点，调用完方法经常不知道外面的变量到底变没变。

## 问题

```csharp
static void ChangeValue(int number) { number = 99; }        // 调用方不变
static void ChangeElement(int[] data) { data[0] = 99; }     // 调用方变了
static void Reassign(int[] data) { data = new int[] { 99 }; }  // 调用方不变
```

**C# 的参数永远是副本，永远按值传递。** 有人总结「值类型按值传递，引用类型按引用传递」，这是错的。如果引用类型真的按引用传递，`Reassign` 换了新数组，调用方的变量就该跟着换。传引用类型时，复制过去的是那 8 个字节的地址，传的依然是副本。

## 裸机写法

```csharp
using System;

namespace Methods
{
    class Program
    {
        static void ChangeValue(int number)
        {
            number = 99;
            Console.WriteLine("  方法内 number = " + number);
        }

        static void ChangeElement(int[] data)
        {
            data[0] = 99;
        }

        static void Reassign(int[] data)
        {
            data = new int[] { 99 };
            Console.WriteLine("  方法内 data[0] = " + data[0]);
        }

        static void Increment(ref int number)
        {
            number = number + 1;
        }

        static bool TryDivide(int a, int b, out int result)
        {
            if (b == 0)
            {
                result = 0;
                return false;
            }
            result = a / b;
            return true;
        }

        static int Sum(params int[] items)
        {
            int total = 0;
            for (int i = 0; i < items.Length; i++)
            {
                total = total + items[i];
            }
            return total;
        }

        static int Factorial(int n)
        {
            if (n <= 1)
            {
                return 1;
            }
            return n * Factorial(n - 1);
        }

        static void Overload(int x)
        {
            Console.WriteLine("Overload(int)");
        }

        static void Overload(long x)
        {
            Console.WriteLine("Overload(long)");
        }

        static int Add(int a, int b, int c = 10)
        {
            return a + b + c;
        }

        static void Main(string[] args)
        {
            int value = 1;
            Console.WriteLine("调用前 value = " + value);
            ChangeValue(value);
            Console.WriteLine("调用后 value = " + value);

            int[] array = new int[1];
            array[0] = 1;
            ChangeElement(array);
            Console.WriteLine("ChangeElement 之后 array[0] = " + array[0]);

            Reassign(array);
            Console.WriteLine("Reassign 之后 array[0] = " + array[0]);

            int counter = 1;
            Increment(ref counter);
            Console.WriteLine("ref 之后 counter = " + counter);

            int result;
            bool ok = TryDivide(7, 2, out result);
            Console.WriteLine("TryDivide(7,2) -> " + ok + ", " + result);
            bool bad = TryDivide(7, 0, out result);
            Console.WriteLine("TryDivide(7,0) -> " + bad + ", " + result);

            Console.WriteLine("Sum()      = " + Sum());
            Console.WriteLine("Sum(1,2,3) = " + Sum(1, 2, 3));
            int[] batch = new int[] { 4, 5 };
            Console.WriteLine("Sum(batch) = " + Sum(batch));

            Console.WriteLine("Add(1,2)          = " + Add(1, 2));
            Console.WriteLine("Add(1,2,3)        = " + Add(1, 2, 3));
            Console.WriteLine("Add(c:0, b:2, a:1) = " + Add(c: 0, b: 2, a: 1));

            Console.WriteLine("5! = " + Factorial(5));

            Overload(1);
            Overload(3000000000L);
            short s = 1;
            Overload(s);
        }
    }
}
```

```text
调用前 value = 1
  方法内 number = 99
调用后 value = 1
ChangeElement 之后 array[0] = 99
  方法内 data[0] = 99
Reassign 之后 array[0] = 99
ref 之后 counter = 2
TryDivide(7,2) -> True, 3
TryDivide(7,0) -> False, 0
Sum()      = 0
Sum(1,2,3) = 6
Sum(batch) = 9
Add(1,2)          = 13
Add(1,2,3)        = 6
Add(c:0, b:2, a:1) = 3
5! = 120
Overload(int)
Overload(long)
Overload(int)
```

## 逐段拆解

### 签名：名字加参数列表

方法的**签名（signature）**由方法名和参数类型列表组成。`Overload(int)` 和 `Overload(long)` 签名不同，可以共存，这叫**重载（overload）**。返回类型**不属于签名**，`static int F()` 和 `static string F()` 不能共存，编译器报 `CS0111`，因为调用处 `F()` 不带返回类型信息，没法选。参数名也不属于签名，`F(int a)` 和 `F(int b)` 是同一个方法。

### 调用栈：局部变量活在哪

**参数进入方法时永远是副本**，因为方法调用会在栈上压出一个新栈帧，把实参复制进新帧的参数槽。看 `ChangeValue(value)` 跑起来时的内存：

```text
高地址
┌───────────────────────────────────┐
│ Main 的栈帧                       │
│   value  = 1                      │
│   array  = 0x2a10 ────────────────┼──> 堆上的 int[1]
├───────────────────────────────────┤
│ ChangeValue 的栈帧                │
│   number = 1     ← value 的副本   │
│   返回地址 → Main                 │
└───────────────────────────────────┘
低地址
```

一次调用分四步。调用方先把实参**复制**到新栈帧的参数槽，再压入返回地址、下移栈指针分配局部变量。方法体在这块新内存里跑完，`return` 时放好返回值并弹回栈指针，栈帧立刻作废。`number = 99` 改的是 `ChangeValue` 自己的 4 个字节，`Main` 里的 `value` 在另一个地址上。递归的代价也来自这里，`Factorial(5)` 会压 5 个帧，每个帧都有自己的 `n`。

### 三个实验，一条规则

不管是 `int` 还是 `int[]`，**传进去的参数永远是副本**。`ChangeValue` 复制 4 个字节，方法里怎么改调用方都看不见。`ChangeElement` 复制 8 字节的地址，两个地址指向堆上同一个数组对象，所以改元素调用方看得见：

```text
Main 栈帧                  ChangeElement 栈帧
┌──────────────┐          ┌──────────────┐
│ array [0x2a10]│          │ data  [0x2a10]│  ← 地址的副本
└───────┬──────┘          └───────┬──────┘
        └───────────┬─────────────┘
                    ▼
           ┌─────────────────┐
           │ 堆上的 int[1]   │  ← 唯一的对象
           └─────────────────┘
```

`Reassign` 把 `data` 指向一个新数组，改的是**自己那份地址副本**，`Main` 的 `array` 还指着老数组。所以调用方看到的 `99` 是实验 2 改的，不是实验 3 改的。

| 你传的东西 | 传过去的是什么 | 改「参数本身」 | 改「参数指向的对象」 |
| --- | --- | --- | --- |
| `int` | 4 个字节的值 | 调用方不受影响 | 不适用 |
| `int[]` | 8 个字节的地址 | 调用方不受影响 | 调用方受影响 |
| `string` | 8 个字节的地址 | 调用方不受影响 | 不可变，改不了 |

「按引用传递」之所以害人，是因为它把「传的东西是地址」和「按引用传」混在了一起。在 C# 里，**传的方式永远是复制，只不过复制的可以是地址**。

### `ref` 与 `out`

想让方法改调用方的变量，必须显式声明 `ref`。这时栈帧里不再放副本，而是放一个**指向调用方变量的引用**，方法里对 `number` 的读写直接落在 `counter` 那块内存上。调用方和被调方都必须写 `ref`，漏写就编译失败（`CS1620`），这样调用处一眼就能看出「这行会改我的变量」。

`out` 是 `ref` 的变体，规则正好相反。`ref` 要求调用前已经赋值，`out` 不要求；`out` 要求方法在每条返回路径上都必须给参数赋值，漏一条就报 `CS0177`。

`out` 天生用来做输出，这就是 `int.TryParse` 的模式。解析用户输入失败属于**预期内的结果**，用 `bool` 加 `out` 返回，比抛异常便宜，也比吞掉错误更难被忽略（第十七章会展开讲）。

### `in`、可选参数、命名参数、`params`

`in` 是只读的按引用传递，只为省一次复制。`int` 只有 4 字节，`DateTime` 只有 8 字节，直接复制比建立间接引用还快，日常基本用不到。只有大 `struct` 才值得用 `in`，而大 `struct` 通常该做成 `class`（第八章）。

`static int Add(int a, int b, int c = 10)` 里的 `c = 10` 是**可选参数**，调用 `Add(1, 2)` 时编译器替你补上 `10`。**命名参数**允许按名字传参，比如 `Add(c: 0, b: 2, a: 1)` 得 `3`，用来解决参数太多记不住顺序，或只想指定后面某个可选参数。代价是参数名成了公开 API 的一部分。

`params` 让最后一个参数接受任意个实参。`Sum(params int[] items)` 的三种调用：

```csharp
Sum();              // 空数组，得 0
Sum(1, 2, 3);       // 编译器生成 new int[] { 1, 2, 3 }
Sum(batch);         // 直接传数组，不复制
```

`Sum()` 得到 `0` 而不是 `null`，因为编译器传的是空数组。`Sum(1,2,3)` 每次调用都会在堆上分配一个新数组，高频循环（热路径）里要小心。

### 递归：栈深度是硬上限

`Factorial(5)` 的栈是 `Main → Factorial(5) → Factorial(4) → … → Factorial(1)`，返回时从最里面往外套：`1`、`2`、`6`、`24`、`120`。

C# 语言**不保证尾调用优化**，C# 编译器不会生成尾调用指令，就算你写成尾递归，也照样会层层压栈。Windows 上主线程栈默认 1 MB，一个简单的递归帧占几十到一百多字节，实际能撑几千到几万层。

超了就是 `StackOverflowException`，而且外层 `try/catch` 根本**抓不住**。栈已经满了，异常处理本身也需要栈空间，.NET 只能直接终止进程。写递归必须有明确终止条件，也要先确认深度可控，比如树不会有一万层。

## 另一种写法会怎样

可选参数的默认值有个很隐蔽的行为，**它在编译期被烧进调用方**。建两个项目，`Lib` 提供方法，`App` 在 `.csproj` 里用 `<Reference>` + `HintPath` 直接引用已经编好的 `Lib.dll`（不要用项目间源码引用 `ProjectReference`，否则重编 `App` 时会顺带重编 `Lib`）：

```csharp
// Lib/Lib.cs
namespace Lib
{
    public class Calc
    {
        public static int Add(int a, int b = 10)
        {
            return a + b;
        }
    }
}
```

```csharp
// App/Program.cs
using System;
using Lib;

namespace App
{
    class Program
    {
        static void Main(string[] args)
        {
            Console.WriteLine("Add(1) = " + Calc.Add(1));
        }
    }
}
```

第一次编译运行，输出 `Add(1) = 11`。把 `Lib` 里的默认值改成 `b = 20`，**只重新编译 `Lib`**，不碰 `App`，再运行：

```text
Add(1) = 11
```

还是 11。把 `App` 重新编译一次再跑，才得到 `Add(1) = 21`。调用 `Calc.Add(1)` 时，编译器直接把它翻译成 `Calc.Add(1, 10)`，把常量 `10` 写进了 `App` 的 IL。`App` 运行时不读 `Lib` 的元数据查默认值，它根本不知道有默认值这回事。

发一个 NuGet 包（.NET 的包管理器，相当于 npm 或 PyPI），改了默认参数，把版本从 `1.2.3` 升到 `1.2.4`，所有没重新编译的下游项目行为都不会变。更糟的是同一个系统里一部分项目重编了、一部分没重编，同一个库会表现出两种行为。

所以**不要用默认值传递业务配置**，它只适合几乎永远不变的默认行为。真要改默认值，按破坏性变更升大版本，让下游有意识地升级。

## 坑

::: pitfall
**重载决议挑「最不意外」的那个，不是你以为的那个。**

```csharp
// 片段：两个重载 + 一次调用
static void Pick(int x) { }
static void Pick(long x) { }

short s = 1;
Pick(s);        // Pick(int)
```

`short` 能隐式转成 `int` 和 `long`，两个都合法，编译器会挑范围更窄、更贴近 `short` 的 `int`。更坑的是 `null`，`Show(string)` 和 `Show(object)` 共存时，`Show(null)` 选更具体的 `string`；再加一个 `Show(int[])`，`Show(null)` 就因为不明确而编译失败。

参数类型明显不同的重载（`int` 和 `string`）没问题；靠隐式转换区分的重载（`int` 和 `long`）非常危险，一个 `short` 变量就能改变选中的目标。
:::

::: pitfall
**`out` 保证「赋过值」，不保证「值有意义」。**

漏了 `result = 0;` 那行，编译器报 `CS0177`，很严。但它只保证一定赋过值，不保证值有效。`TryDivide(7, 0, out result)` 返回 `false`，`result` 是 `0`，调用方如果只看 `result` 不看返回值，就会把 `0` 当成真实的商。检查 `bool` 返回值的义务在调用方，编译器帮不了你。
:::

::: pitfall
**递归深度由输入决定。**

```csharp
static int Count(int[] data, int index)
{
    if (index >= data.Length)
    {
        return 0;
    }
    return 1 + Count(data, index + 1);
}
```

一千万个元素的数组会让这段代码直接把进程干掉，没有任何 `catch` 能接住。数组遍历用 `for`，把递归留给结构本身就是递归的场景，比如树、语法树、分治算法，深度只和 `log n` 或树高相关。
:::

## 收束

参数传递只有**按值**这一种语义。值类型复制数据，引用类型复制地址。凡是困惑「为什么我改了它却没变」，都是忘了「地址也是个值」。`ref` 和 `out` 依然按值传递，只不过传的值变成了指向调用方变量的引用，而且语法强制两边显式声明。

::: recap
方法在运行时就是一个栈帧，参数、局部变量、返回地址都在里面，方法返回时整块作废。参数进入这个帧永远靠复制，复制 4 字节的 `int`，或者复制 8 字节的地址。

`ref`/`out` 把指向调用方变量的引用放进栈帧；`in` 是只读版本，只为省一次大 `struct` 的复制。可选参数的默认值在编译期被烧进调用方，它不是配置项，而是公开 API 合约的一部分。

判断一段代码能不能安全改参数，只问一句：这个参数是值，还是地址？如果是地址，我改的是地址本身，还是地址指向的东西？
:::

## 练习

1. 写 `static void Swap(ref int a, ref int b)` 交换两个整数。然后去掉 `ref`，观察调用方为什么没变。
2. 写 `static bool TryParsePositive(string text, out int value)`：文本是正整数时返回 `true` 并输出值，否则返回 `false` 且 `value` 为 `0`。用 `"42"`、`"-1"`、`"abc"` 测试。
3. 分别用 `Sum(1,2,3)` 和 `Sum(new int[] { 1, 2, 3 })` 调用，在方法里打印 `items.Length`，确认两条路径都对。
4. 把 `Factorial` 改写成循环版本，比较 `n = 20` 时的结果。`int` 在哪个 `n` 上开始溢出？换成 `long` 再找一次边界。
