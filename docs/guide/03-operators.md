---
title: 3. 表达式与运算符
---

# 3. 表达式与运算符

上一章你把一个值复制到另一个变量里。这一章问一个更小的问题：`b + 1` 到底做了什么？答案取决于 `b` 的类型，而 C# 允许你用同一个符号写完全不同的事。

## 问题

```csharp
int a = 7;
int b = 2;
Console.WriteLine(a / b);         // 3，不是 3.5
Console.WriteLine(1 + 2);         // 3
Console.WriteLine("1" + 2);       // 12
Console.WriteLine(1 + 2 + "3");   // 33
```

同一个 `+`，三种结果。运算符在 C# 里是**绑定在类型上的一组方法**。编译器看到 `a + b`，先看两个操作数的静态类型，再选对应的 `+` 实现。

表达式的类型由操作数决定，运算符的行为由那对类型决定。搞错任何一半，代码不会报错，只会安静地算出错误结果。

## 裸机写法

```csharp
using System;

namespace Operators
{
    class Program
    {
        static int calls = 0;

        static bool Tick(bool value)
        {
            calls = calls + 1;
            return value;
        }

        static void Main(string[] args)
        {
            // 1. 整数除法与取模
            Console.WriteLine("7 / 2    = " + (7 / 2));
            Console.WriteLine("-7 / 2   = " + (-7 / 2));
            Console.WriteLine("7 / -2   = " + (7 / -2));
            Console.WriteLine("7 % 2    = " + (7 % 2));
            Console.WriteLine("7 % -2   = " + (7 % -2));
            Console.WriteLine("-7 % 2   = " + (-7 % 2));
            Console.WriteLine("-7 / 2.0 = " + (-7 / 2.0));

            // 2. 显式转换：截断，不抛异常
            long wide = 3000000000L;
            Console.WriteLine("(int)3000000000L = " + (int)wide);
            double price = 3.9;
            Console.WriteLine("(int)3.9         = " + (int)price);

            // 3. Convert：抛异常，而且会四舍五入
            try
            {
                Console.WriteLine("Convert.ToInt32(3000000000) = " + Convert.ToInt32(wide));
            }
            catch (OverflowException e)
            {
                Console.WriteLine("Convert 抛了 " + e.GetType().Name);
            }
            Console.WriteLine("Convert.ToInt32(3.9) = " + Convert.ToInt32(price));
            Console.WriteLine("Convert.ToInt32(2.5) = " + Convert.ToInt32(2.5));

            // 4. 溢出与 checked
            int max = int.MaxValue;
            Console.WriteLine("int.MaxValue + 1 = " + (max + 1));
            try
            {
                Console.WriteLine("checked: " + checked(max + 1));
            }
            catch (OverflowException e)
            {
                Console.WriteLine("checked 抛了 " + e.GetType().Name);
            }

            // 5. 短路：右操作数有没有被执行
            calls = 0;
            bool r1 = false && Tick(true);
            Console.WriteLine("false && Tick -> " + r1 + "，calls = " + calls);
            calls = 0;
            bool r2 = false & Tick(true);
            Console.WriteLine("false &  Tick -> " + r2 + "，calls = " + calls);

            // 6. 位标志
            int read = 1;
            int write = 2;
            int delete = 4;
            int perms = read | write;
            Console.WriteLine("perms = " + perms);
            Console.WriteLine("有 read   = " + ((perms & read) != 0));
            Console.WriteLine("有 delete = " + ((perms & delete) != 0));
            Console.WriteLine("去掉 write = " + (perms & ~write));
            Console.WriteLine("1 << 5    = " + (1 << 5));
            Console.WriteLine("-8 >> 1   = " + (-8 >> 1));

            // 7. 优先级与结合性
            Console.WriteLine("10 - 2 - 3 = " + (10 - 2 - 3));
            Console.WriteLine("1 << 2 + 3 = " + (1 << 2 + 3));
            Console.WriteLine("1 | 2 & 3  = " + (1 | 2 & 3));

            // 8. 三元与自增
            int score = 58;
            string label = score >= 60 ? "pass" : "fail";
            Console.WriteLine("score " + score + " -> " + label);
            int i = 5;
            Console.WriteLine("i++ 的值 = " + (i++) + "，之后 i = " + i);
            int j = 5;
            Console.WriteLine("++j 的值 = " + (++j) + "，之后 j = " + j);

            // 9. 浮点相等
            double x = 0.1 + 0.2;
            Console.WriteLine("x == 0.3  : " + (x == 0.3));
            Console.WriteLine("x - 0.3   : " + (x - 0.3));
            Console.WriteLine("容差比较  : " + (Math.Abs(x - 0.3) < 1e-9));

            // 10. 同一个 ==，两种语义
            string s1 = "abc";
            string s2 = new string(new char[] { 'a', 'b', 'c' });
            object o1 = s1;
            object o2 = s2;
            Console.WriteLine("string 的 == : " + (s1 == s2));
            Console.WriteLine("object 的 == : " + (o1 == o2));
        }
    }
}
```

```text
7 / 2    = 3
-7 / 2   = -3
7 / -2   = -3
7 % 2    = 1
7 % -2   = 1
-7 % 2   = -1
-7 / 2.0 = -3.5
(int)3000000000L = -1294967296
(int)3.9         = 3
Convert 抛了 OverflowException
Convert.ToInt32(3.9) = 4
Convert.ToInt32(2.5) = 2
int.MaxValue + 1 = -2147483648
checked 抛了 OverflowException
false && Tick -> False，calls = 0
false &  Tick -> False，calls = 1
perms = 3
有 read   = True
有 delete = False
去掉 write = 1
1 << 5    = 32
-8 >> 1   = -4
10 - 2 - 3 = 5
1 << 2 + 3 = 32
1 | 2 & 3  = 3
score 58 -> fail
i++ 的值 = 5，之后 i = 6
++j 的值 = 6，之后 j = 6
x == 0.3  : False
x - 0.3   : 5.551115123125783E-17
容差比较  : True
string 的 == : True
object 的 == : False
```

## 逐段拆解

### 整数除法向零截断

`7 / 2` 得 `3`，`-7 / 2` 得 `-3`。C# 的整数除法是**向零截断**，`-3.5` 截成 `-3` 而不是 `-4`。写惯 Python `//`（向下取整）的人，碰到负数除法时会在这里算错一次。

取模的符号跟着**被除数**走，`7 % -2` 是 `1`，`-7 % 2` 是 `-1`，跟除数无关。拿 `a % b` 做正数取模时，一旦输入负数就会算出负结果，必须手动修正（`int r = value % 10;` 后补一句 `if (r < 0) r = r + 10;`）。想保留小数，先把一个操作数变成浮点，`-7 / 2.0` 会把另一个自动提升，得到 `-3.5`。

### 隐式转换只往宽的方向走

`int` 到 `long`、`float` 到 `double` 不会丢信息，`long` 到 `double` 不会超范围（但大整数可能丢精度）。这类往宽方向走的转换由编译器自动完成，叫**隐式转换（implicit conversion）**。反方向 `long` 到 `int` 可能放不下，必须显式写 `(int)`。

`(int)3000000000L` 得到 `-1294967296`，不抛异常也没有警告。强制转换直接截出低 32 位，按有符号整数解释，`(int)3.9` 也直接扔掉小数部分得到 `3`。把超过 21 亿的 `long` 强转成 `int` 时，数值会在这里静默回绕出错。

`Convert.ToInt32` 走另一套规则。它先检查范围，放不下就抛 `OverflowException`；对浮点做银行家舍入（round half to even，遇到 `.5` 向最近的偶数凑），所以 `3.9` 变 `4`，`2.5` 变 `2`，`3.5` 变 `4`。

| 写法 | 溢出时 | 小数部分 |
| --- | --- | --- |
| `(int)x` | 静默回绕 | 截断 |
| `Convert.ToInt32(x)` | 抛 `OverflowException` | 银行家舍入 |

值来自用户输入，用 `Convert` 或 `int.TryParse`（第五章）；值来自二进制协议，用强制转换，因为回绕正是你要的行为。

### `checked` 与默认上下文

默认上下文是 `unchecked`，`int.MaxValue + 1` 静默回绕成 `int.MinValue`，这是 C 系语言留下的传统。`checked` 是表达式级开关，可以包住一个表达式、语句块或整个方法，溢出时直接抛 `OverflowException`。也可以在项目里全局打开：

```xml
<PropertyGroup>
  <CheckForOverflowUnderflow>true</CheckForOverflowUnderflow>
</PropertyGroup>
```

钱相关的项目适合打开这项设置。代价是每次算术多几条指令，换来溢出时立刻抛异常。异常能被抓到，回绕出来的负数却会被存进数据库。

常量表达式走另一套规则。`int x = 2147483647 + 1;` 在编译期就算出来了，直接编译失败（`CS0220`）。「溢出会被发现」只在常量上成立，换成变量就不灵了。

`byte`、`short`、`char` 参与算术时会一律先提升成 `int`。写 `byte b = 200; b = b + 100;` 会编译失败，必须写成 `(byte)(b + 100)`，存回去只剩低 8 位 `44`。只要拿小整数做加减再写回原变量，第一步就会撞上这个编译错误。

### `&&` 与 `&`：一个会停，一个不会

```text
false && Tick -> False，calls = 0
false &  Tick -> False，calls = 1
```

`&&` 会**短路（short-circuit）**，左边是 `false`，整个表达式结果已定，右边根本不求值。`&` 不短路，两边都算，它是按位与的布尔版本。日常条件判断一律用 `&&` 和 `||`，把 `&` 和 `|` 留给位运算。写 `if (s != null & s.Length > 0)` 时，`s` 为 `null` 照样会去读 `s.Length`，当场抛 `NullReferenceException`，换成 `&&` 才会停住。

### 位运算：把一组布尔塞进一个整数

`&` 与、`|` 或、`^` 异或、`~` 取反，配上移位，就能用 32 个 bit 存 32 个开关。

```csharp
int read = 1;                          // 0001
int write = 2;                         // 0010
int delete = 4;                        // 0100

int perms = read | write;              // 0011，打开两个
bool canRead = (perms & read) != 0;    // 检查某一位
perms = perms & ~write;                // 清掉某一位
perms = perms ^ delete;                // 翻转某一位
```

`~write` 把 `0010` 翻成 `...11111101`，再按位与，只清掉 `write` 这一位。别用减法清标志位，一旦那一位本来就没开，减法会借位，把其他权限位全搞乱。

用一个整数代替四个 `bool`，就能把整组开关塞进一个数据库列、HTTP header 或协议字段。C# 的 `[Flags]` 枚举（第九章）底层就是这套位运算。

移位有两个细节。`<<` 左移时右边补 0；`>>` 对 `int` 是**算术右移**，左边补符号位，所以 `-8 >> 1` 得 `-4`。如果你以为右移会在左边补 0，拿负数做位拆分时就会算错。

### 优先级与结合性

```text
10 - 2 - 3 = 5
1 << 2 + 3 = 32
1 | 2 & 3  = 3
```

`-` 左结合，`10 - 2 - 3` 等价于 `(10 - 2) - 3`。减法、除法、取模都左结合，写 `a - b - c` 时如果心里想的是减去 `b + c`，漏加括号就会算错。

`+` 的优先级比 `<<` 高，`1 << 2 + 3` 算的是 `1 << (2 + 3)` 得 `32`，很多人写移位时会误读成 `(1 << 2) + 3` 得 `7`。移位低于加减、高于比较，这个位置很难记住。位运算里 `&` 高于 `^` 高于 `|`，和 `&&` 高于 `||` 一样，所以 `1 | 2 & 3` 是 `1 | (2 & 3)` 得 `3`。

优先级表有十几级，不用背。记住三条就行：一元运算符最高；算术高于移位，移位高于比较，比较高于位运算，位运算高于逻辑运算；**不确定就加括号**。括号成本是零，读错表达式的成本是线上 bug。

### 三元、自增、浮点相等

`条件 ? 真值 : 假值` 是表达式，有值，可以直接赋给变量。两个分支的类型必须能统一，`int` 和 `string` 混着写编译不过。它只适合「两个值里选一个」，一旦嵌套三层就没人读得动：

```csharp
int score = 95;
string level = score > 90 ? "A" : score > 80 ? "B" : score > 60 ? "C" : "F";
```

这行能跑对，但读起来得回溯三层，第四章会讲怎么拆。

`i++` 先取值再加，`++i` 先加再取值。作为独立语句两者等价，编译出的 IL 也一样，差别只在放进大表达式里才会冒出来。别在同一个表达式里对同一个变量又读又写，虽然 C# 规定了求值顺序，但没人读代码时记得住。

浮点相等必须用容差。`0.1 + 0.2` 和 `0.3` 相差约 `5.5 × 10^-17`，`==` 差一个 bit 就是 `false`，拿浮点做累计金额或精确阈值判断时会直接踩空。金额从源头用 `decimal`，物理量写成 `Math.Abs(x - 0.3) < 1e-9`。

还有两个容易踩空的特殊值：`double.NaN == double.NaN` 永远是 `false`，判断非法数值必须用 `double.IsNaN`；`0.0 == -0.0` 则是 `true`，尽管它们的位模式不同。

### 同一个 `==`，两种语义

```text
string 的 == : True
object 的 == : False
```

`s1` 和 `s2` 内容相同但是两个对象。`s1 == s2` 走 `string` 重载的 `==`，比内容，得 `True`；`o1 == o2` 走 `object` 的 `==`，比地址，得 `False`。

**同一个符号，因为静态类型不同，绑定了两个不同的方法。** 运算符在 C# 里就是名字特殊的成员函数，编译器在编译期按操作数的静态类型选好实现并定死。`o1` 的静态类型是 `object`，哪怕运行时装着字符串，走的依然是 `object` 的 `==`。

把字符串塞进 `object`、`ArrayList` 或 `Dictionary<string, object>`，取出来直接 `==`，哪怕内容一模一样，只要不是同一个对象实例，结果就会踩坑变成 `False`。`Equals` 和 `==` 有时不一致也是这个原因，`Equals` 是虚方法（按运行时真实类型分派，类似 Python/JS 里的方法重写），而 `==` 在编译期就静态绑定了。

## 另一种写法会怎样

漏写短路运算符不会只拖慢性能，它会**直接崩**。

```csharp
string input = null;
bool ok = input != null & input.Length > 0;
```

```text
Unhandled exception. System.NullReferenceException: Object reference not set to an instance of an object.
   at Operators.Program.Main(String[] args)
```

`&` 两边都要求值，`input.Length` 一定会执行，`input` 是 `null`，炸。换成 `&&` 就没事。

## 坑

::: pitfall
**混合符号类型会把结果悄悄升成 `long`。**

```csharp
uint a = 1;
int b = -1;
long sum = a + b;      // 0，类型是 long
```

`uint + int` 的结果类型是 `long`，因为 `uint` 装不下负数，`int` 装不下 `uint` 的大值，编译器只能往宽了升。这套「二进制数值提升」规则很绕，业务代码里尽量别用 `uint` 和 `ushort`，留给协议解析和调用原生 C 库（P/Invoke），日常用 `int` 和 `long` 就行。
:::

::: pitfall
**`checked` 不管浮点。**

```csharp
double d = double.MaxValue;
double e = d * 2;      // Infinity，不抛
double s = 1.0 / 0.0;  // Infinity，不抛
```

`checked` 只对整数运算生效。浮点溢出得到 `Infinity`，下溢得到 `0`，除零得到 `Infinity` 或 `NaN`，全都不抛异常；整数除零在除数是常量 `0` 时直接编译失败，除数是变量时运行时抛 `DivideByZeroException`。处理浮点结果时，除了容差比较，还要检查 `IsInfinity` 和 `IsNaN`。
:::

::: pitfall
**用 `==` 比较浮点业务结果。**

```csharp
double total = 0;
for (int i = 0; i < 10; i++)
{
    total = total + 0.1;
}
Console.WriteLine(total == 1.0);    // False
```

十次 `+ 0.1` 之后 `total` 是 `0.9999999999999999`。这个循环在金额计算里会直接导致对不上账。要么从源头用 `decimal`，要么比较时给一个明确的容差。
:::

## 收束

运算符是挂在类型上的方法，编译器按操作数的**静态类型**选实现。所以 `int / int` 是整数除法，`double / int` 是浮点除法；`string == string` 比内容，`object == object` 比地址；`&&` 短路，`&` 不短路。

写表达式前先确认两件事，每个操作数的类型是什么，以及这个类型有没有重载你要的运算符。两件事都清楚，结果就是确定的。

::: recap
C# 的运算符是类型上的一组方法。「操作数类型 + 运算符」决定一切：截断还是四舍五入、比内容还是比地址、短路还是全算。

整数溢出默认静默，浮点默认不精确，`Convert` 默认抛异常。这三个默认行为逼着你显式选择：用 `checked` 把溢出变成异常，用容差比较处理浮点误差，用 `decimal` 把钱从二进制浮点里救出来。

判断一个表达式会不会坑你，只看两件事：操作数是不是同一个类型家族，以及这个运算符在这个类型上有没有被重载过。
:::

## 练习

1. 把 `7 / 2` 改成 `(double)7 / 2` 和 `7 / (double)2`，确认结果一样。解释为什么 `(double)(7 / 2)` 不行。
2. 写 `bool IsEven(int n)` 用 `n % 2 == 0` 实现，用 `-3` 和 `-4` 测试，确认取模符号规则。
3. 用位运算做三个开关的权限系统：`read`、`write`、`admin`，写 `Grant`、`Revoke`、`Has` 三个方法，全部用 `int` 参数。
4. 从 `int.MaxValue - 3` 开始每次加 1 打印五次，分别在默认上下文和 `checked` 下跑，记录差异。
