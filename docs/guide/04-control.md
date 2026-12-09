---
title: 4. 控制流：把判断写成路径
---

# 4. 控制流：把判断写成路径

上一章你算出了表达式的值。这一章用这些值决定执行顺序，同一个方法，输入不同，走的路不同。控制流决定了你的代码有多少条能被测试到的路径。

## 问题

一个发货判断：地址有效、已付款、有库存，才能发货，否则返回具体原因。第一版写出来是三层的：

```csharp
static string ShipOld(int stock, bool paid, bool addressValid)
{
    if (addressValid)
    {
        if (paid)
        {
            if (stock > 0)
            {
                return "shipped";
            }
            else
            {
                return "out-of-stock";
            }
        }
        else
        {
            return "unpaid";
        }
    }
    else
    {
        return "bad-address";
    }
}
```

这段代码逻辑没错。但只要新需求进来，比如黑名单用户不能发货，你就得再加一层 `if`，把里面所有代码右移四个空格。再来一条「超过 24 小时未付款要取消」，再右移一次。三个星期后它就成了七层嵌套，`return` 被挤到屏幕右边。要读懂其中任何一条 `return`，都必须先在脑子里压六层条件，这个方法到底有几种结局，谁也说不清。

## 裸机写法

```csharp
using System;

namespace Control
{
    class Program
    {
        static string ShipOld(int stock, bool paid, bool addressValid)
        {
            if (addressValid)
            {
                if (paid)
                {
                    if (stock > 0)
                    {
                        return "shipped";
                    }
                    else
                    {
                        return "out-of-stock";
                    }
                }
                else
                {
                    return "unpaid";
                }
            }
            else
            {
                return "bad-address";
            }
        }

        static string ShipNew(int stock, bool paid, bool addressValid)
        {
            if (!addressValid)
            {
                return "bad-address";
            }
            if (!paid)
            {
                return "unpaid";
            }
            if (stock <= 0)
            {
                return "out-of-stock";
            }
            return "shipped";
        }

        static void Main(string[] args)
        {
            string[] commands = new string[] { "add", "sub", "mul" };
            for (int i = 0; i < commands.Length; i++)
            {
                switch (commands[i])
                {
                    case "add":
                        Console.WriteLine("add -> +");
                        break;
                    case "sub":
                    case "minus":
                        Console.WriteLine(commands[i] + " -> -");
                        break;
                    case "mul":
                        Console.WriteLine("mul -> *");
                        goto case "div";
                    case "div":
                        Console.WriteLine("mul -> /");
                        break;
                    default:
                        Console.WriteLine("? -> ?");
                        break;
                }
            }

            for (int i = 0; i < 3; i++)
            {
                Console.WriteLine("for      " + i);
            }
            int k = 0;
            while (k < 3)
            {
                Console.WriteLine("while    " + k);
                k = k + 1;
            }
            int m = 0;
            do
            {
                Console.WriteLine("do-while " + m);
                m = m + 1;
            }
            while (m < 3);

            for (int i = 0; i < 3; i++)
            {
                for (int j = 0; j < 3; j++)
                {
                    if (j == 1)
                    {
                        break;
                    }
                    Console.WriteLine("  i=" + i + " j=" + j);
                }
            }

            for (int i = 0; i < 3; i++)
            {
                for (int j = 0; j < 3; j++)
                {
                    if (i * j == 2)
                    {
                        Console.WriteLine("  找到 i=" + i + " j=" + j);
                        goto Done;
                    }
                }
            }
        Done:
            Console.WriteLine("  跳出双层循环");

            int[] numbers = new int[] { 10, 20, 30 };
            try
            {
                for (int i = 0; i <= numbers.Length; i++)
                {
                    Console.WriteLine("  numbers[" + i + "] = " + numbers[i]);
                }
            }
            catch (IndexOutOfRangeException e)
            {
                Console.WriteLine("  越界: " + e.Message);
            }

            Console.WriteLine("old = " + ShipOld(0, true, true));
            Console.WriteLine("new = " + ShipNew(0, true, true));
            Console.WriteLine("old = " + ShipOld(5, false, true));
            Console.WriteLine("new = " + ShipNew(5, false, true));
        }
    }
}
```

```text
add -> +
sub -> -
mul -> *
mul -> /
for      0
for      1
for      2
while    0
while    1
while    2
do-while 0
do-while 1
do-while 2
  i=0 j=0
  i=1 j=0
  i=2 j=0
  找到 i=1 j=2
  跳出双层循环
  numbers[0] = 10
  numbers[1] = 20
  numbers[2] = 30
  越界: Index was outside the bounds of the array.
old = out-of-stock
new = out-of-stock
old = unpaid
new = unpaid
```

## 逐段拆解

### `if` 的条件必须是 `bool`

Python 和 JS 里习惯把非零当真，C# 不认这一套，条件必须是 `bool`。写 `int count = 1;` 再写 `if (count)`，编译器直接报 `CS0029`（无法将类型“int”隐式转换为“bool”）。在 C 或 JS 里手滑把 `==` 写成 `=`（`if (count = 1)`）会变成赋值加永真，在 C# 里这一步直接编译失败。

`else if` 就是 `else` 里再套一个 `if`，各分支互斥、按顺序判断，第一个成立的赢。写分数档位或区间判断时最容易踩顺序坑：把 `score >= 60` 放在 `score >= 90` 前面，90 分也会掉进第一个分支，后面的分支永远走不到。

### `switch`：不允许贯穿

`commands` 里只有 `"sub"`，代码里 `case "sub":` 下面没有任何语句，直接跟 `case "minus":`，让两个标签共享同一个分支。这是允许的，C# 禁止的是「有语句还不 `break`」：

```csharp
case "add":
    Console.WriteLine("add");
case "sub":     // error CS0163: 控制不能从一个 case 标签贯穿到另一个 case 标签
```

这条规则堵住了 C 语言里忘写 `break` 导致两个分支一起跑的 bug。想故意贯穿必须写 `goto case`，像上面 `mul` 分支打印完后用 `goto case "div"` 跳进 `div` 再 `break`。写得这么显眼，就不可能手滑。

传统 `switch` 主要匹配整数、`char`、`bool`、`string` 和 `enum`（现代 C# 语法上也支持匹配浮点，但浮点本就不适合做精确相等判断）。语法上可以省略 `default`，但只要外部输入多出一个未覆盖的值，跳过 `default` 就会静默什么都不做，在协议解析里这往往是数据损坏的起点。

### 三种循环，三种适用场景

`for`、`while`、`do-while` 都能写出同一个循环，输出完全一样。选哪个取决于你想强调什么。

| 写法 | 什么时候用 | 它强调的事 |
| --- | --- | --- |
| `for` | 次数已知，或有明确计数器 | 初始化、条件、推进写在一行 |
| `while` | 次数未知，条件成立就继续 | 只关心「什么时候停」 |
| `do-while` | 至少执行一次：重试、菜单、读流 | 先做，再判断 |

`for` 的三段都能省略，`for (;;)` 就是死循环。手动控制步长时，一旦省略推进段又在某个分支提前 `continue`，就会直接卡进死循环，编译器不会提醒你。`do-while` 适合第一次必须无条件执行的场景，比如读流直到读空、显示菜单直到用户退出、重试直到成功；用 `while` 写就得在循环前面复制一份初始化代码。

### `break` 只跳出一层

输出里 `i=0 j=0`、`i=1 j=0`、`i=2 j=0` 说明，内层的 `break` 只结束内层循环，`j == 1` 时内层退出、外层继续。在双层循环里找到目标就想停下来时，只写 `break` 会让外层继续白跑。真要一次跳出两层，要么在循环外放标签用 `goto` 跳出去，要么把循环抽成方法用 `return` 退出。真实项目里后者更常见，抽出来顺便就能单独测试（第五章）。

`goto` 在 C# 里限制很严，不能跳进别的语句块（比如 `if` 或循环内部），也不能跳出 `finally`，做不出 C 里那种满天飞的跳转。`continue` 跳过本轮剩下的语句进下一轮，相当于单轮迭代上的守卫子句；在 `while` 里用它要留神，如果推进变量那行写在 `continue` 后面，就会踩进死循环。

### 守卫子句：把树拍平成路径

`ShipOld` 有四种结局：`shipped`、`out-of-stock`、`unpaid`、`bad-address`。但读它时，你要在脑子里维护一个「当前在哪个 `if` 里」的栈，才能知道某个 `return` 属于哪条路径。

`ShipNew` 把每条失败条件写成 `if (!条件) return 原因;` 提前结束，所有失败路径排在开头，唯一的成功出口留在最后。每个 `if` 都不带 `else`，缩进不再往右爬。新加一条黑名单校验，只在开头插一行，不用动任何已有代码。

这种写法叫**守卫子句（guard clause）**，几乎所有成熟规范都在推它，好处很实际：

- **可测试性**：每个守卫都是一条独立路径，可以只测它。
- **可审查性**：一眼能看出「什么情况下会失败」，全在开头。
- **可修改性**：新增条件往开头加，不影响已有逻辑。

代价是方法有多个 `return`。如果团队规范硬性要求「一个方法一个出口」，这里会撞车。单出口规范原本是为了在出口统一清理资源，在 C# 里这件事已经被 `using` 语句（类似 Python 的 `with`）和 `try/finally` 解决（第十八章）。多数时候，多出口的守卫子句比深嵌套的单出口更好读。

### 边界：`<=` 与 `<`

数组长度是 3，合法下标只有 0、1、2。写成 `i <= numbers.Length`，到 `i == 3` 时仍会进循环，访问 `numbers[3]` 直接抛 `IndexOutOfRangeException`，就是输出里那行 `Index was outside the bounds of the array.`。在 HTTP 处理里这会让用户看到 500，在批处理里会把前一半数据留在不一致状态。C# 的数组越界在运行时才检查，编译器不替你算边界，遍历数组统一写 `for (int i = 0; i < items.Length; i++)`。

## 另一种写法会怎样

不想把双层循环抽成方法，也不想用 `goto`，很多人会引入标志位：

```csharp
bool found = false;
int foundI = 0;
int foundJ = 0;
for (int i = 0; i < 3 && !found; i++)
{
    for (int j = 0; j < 3 && !found; j++)
    {
        if (i * j == 2)
        {
            found = true;
            foundI = i;
            foundJ = j;
        }
    }
}
```

这样确实避开了 `goto`，但引入三个新问题。多了一个 `found` 和两个结果变量，作用域比循环大；每个循环头都要多挂一个 `&& !found`；性能也没变好，因为 `goto` 本身就是一条跳转指令。在一次跳出多层循环这个场景里，只要标签紧贴在循环正下方、跨度不超过二十行，`goto` 比标志位干净。

## 坑

::: pitfall
**在 `for` 里改循环变量。**

```csharp
for (int i = 0; i < 10; i++)
{
    Console.WriteLine(i);
    i = i + 1;       // 想「跳过下一个」，实际把步长变成 2
}
```

输出 `0 2 4 6 8`。推进段在每轮末尾执行，循环体里再改 `i`，步长就变成 2，循环次数减半。`i` 只是普通变量，编译器不会警告。跳过一轮用 `continue`，提前结束用 `break`，**不要在循环体里给循环变量赋值**。真需要不规则步长，改用 `while` 把推进集中在一处。
:::

::: pitfall
**`while` 忘了推进，就是死循环。**

```csharp
int i = 0;
while (i < 10)
{
    Console.WriteLine(i);
    // 忘了 i = i + 1;
}
```

它会一直打印 `0`，直到你按 Ctrl+C 或进程被系统强杀。在服务端，这个循环会占满一个 CPU 核，让请求永远不返回。`for` 把推进写在头部，忘不掉；`while` 把推进写在体内，一走神就会漏。所以默认优先写 `for`，真要用 `while`，先把推进那行写上，再填中间逻辑。
:::

::: pitfall
**`switch` 不写 `default`，等于给未来埋雷。**

今天 `status` 只有 `"pending"` 和 `"done"`，明天加一个 `"cancelled"`，这个 `switch` 不抛异常、不记日志、也不改状态，数据就静静停在非法状态里。写上 `default` 明确表态，要么抛异常（第十七章），要么记录并转为已知状态，不能什么都不做。
:::

## 收束

控制流是在把状态空间切小。每个 `if` 都在对输入做一次划分，每多一层嵌套，读代码时就得多记一个前提。守住两条线就行：**嵌套超过三层就重构**，人的工作记忆只有三四层，再深就会漏路径。**失败路径写在前面，成功路径留在最后**，守卫子句让方法的前置条件变成代码，而不是注释。

::: recap
`if` 的条件必须是 `bool`，`switch` 不允许隐式贯穿，`break` 只跳一层，这三条规则各堵住了一类 C 时代的 bug。需要跳多层时用 `goto` 或把循环抽成方法，不必为 `goto` 感到道德压力。

三层嵌套的 `if` 和四个守卫子句表达同一件事，但后者的路径是平铺的、可数的、可单独测试的。控制流的形状会跟着代码活很多年，改它的成本远高于第一次就写对。
:::

## 练习

1. 给 `ShipNew` 加一个「黑名单」参数，要求只加一行守卫、不改动任何已有行。然后数一数 `ShipOld` 版本需要改几行。
2. 用 `do-while` 写密码重试：最多三次，密码正确就退出，三次都错就打印锁定。提示：一个计数器加一个「是否成功」的变量。
3. 把本章的 `switch` 改成 `if` 链，观察 `mul` 贯穿到 `div` 的行为怎么用 `if` 表达。哪种更清楚？
4. 写三层嵌套循环，在内层找到满足条件的组合后立刻退出全部三层，分别用标志位和 `goto` 实现，比较行数和可读性。
