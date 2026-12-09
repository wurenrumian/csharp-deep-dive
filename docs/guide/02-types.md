---
title: 2. 类型、变量、栈与堆
---

# 2. 类型、变量、栈与堆

上一章的 `Main` 里有两个变量：`int i` 和 `string[] args`。看起来都是「一个名字装一个值」，改起来行为却完全不同。这一章把这两种行为拆开，直接看它们背后的内存布局。

## 问题

```csharp
int a = 1;
int b = a;
b = 2;              // a 还是 1

int[] arrA = new int[1];
arrA[0] = 1;
int[] arrB = arrA;
arrB[0] = 2;        // arrA[0] 也变成了 2
```

同样是 `b = a`，第一段里 `a` 毫发无损，第二段里 `a` 被人从背后改了。

从 Python 过来的人会困惑：Python 里 `int` 不可变、`list` 可变，但两者都是引用，`b = a` 永远只复制引用。从 Java 过来的人觉得这是常识，但未必知道值类型的字段住在哪。从 C 过来的人以为 `int[]` 就是个指针，然后对 `Length` 从哪来感到困惑。

C# 的规则更直接，**类型分成两类，赋值语义由类型本身决定，不由使用方式决定**。

## 裸机写法

```csharp
using System;

namespace Types
{
    class Holder
    {
        public int Number;
        public string Text;
        public bool Flag;
        public double Ratio;
        public DateTime When;
    }

    class Program
    {
        static void Main(string[] args)
        {
            // 1. 值类型赋值
            int a = 1;
            int b = a;
            b = 2;
            Console.WriteLine("int  a = " + a + ", b = " + b);

            // 2. 引用类型赋值
            int[] arrA = new int[1];
            arrA[0] = 1;
            int[] arrB = arrA;
            arrB[0] = 2;
            Console.WriteLine("int[] a[0] = " + arrA[0] + ", b[0] = " + arrB[0]);
            Console.WriteLine("ReferenceEquals(arrA, arrB) = " + object.ReferenceEquals(arrA, arrB));

            // 3. 字段有默认值
            Holder h = new Holder();
            Console.WriteLine("默认 int      = " + h.Number);
            Console.WriteLine("默认 string 是 null = " + (h.Text == null));
            Console.WriteLine("默认 bool     = " + h.Flag);
            Console.WriteLine("默认 double   = " + h.Ratio);
            Console.WriteLine("默认 DateTime = " + h.When.ToString("yyyy-MM-dd HH:mm:ss"));

            // 4. string 的两个身份
            string s1 = "abc";
            string s2 = new string(new char[] { 'a', 'b', 'c' });
            Console.WriteLine("s1 == s2             : " + (s1 == s2));
            Console.WriteLine("ReferenceEquals      : " + object.ReferenceEquals(s1, s2));
            string s3 = s1;
            Console.WriteLine("ReferenceEquals(s1,s3): " + object.ReferenceEquals(s1, s3));
            string s4 = s1 + "!";
            Console.WriteLine("拼接后 s1 = " + s1 + ", s4 = " + s4);

            // 5. double 与 decimal
            double d = 0.1 + 0.2;
            decimal m = 0.1m + 0.2m;
            Console.WriteLine("double  0.1+0.2 = " + d.ToString("R"));
            Console.WriteLine("decimal 0.1+0.2 = " + m);
            Console.WriteLine("double == 0.3   = " + (d == 0.3));

            // 6. sizeof
            Console.WriteLine("sizeof(int)     = " + sizeof(int));
            Console.WriteLine("sizeof(long)    = " + sizeof(long));
            Console.WriteLine("sizeof(double)  = " + sizeof(double));
            Console.WriteLine("sizeof(decimal) = " + sizeof(decimal));
            Console.WriteLine("sizeof(char)    = " + sizeof(char));
            Console.WriteLine("sizeof(bool)    = " + sizeof(bool));

            // 7. DateTime 是 struct
            DateTime t1 = new DateTime(2026, 1, 1);
            DateTime t2 = t1;
            t2 = t2.AddDays(1);
            Console.WriteLine("t1 = " + t1.ToString("yyyy-MM-dd") + ", t2 = " + t2.ToString("yyyy-MM-dd"));

            // 8. 装箱
            object boxed = 42;
            Console.WriteLine("boxed = " + boxed + ", type = " + boxed.GetType().Name);
        }
    }
}
```

```text
int  a = 1, b = 2
int[] a[0] = 2, b[0] = 2
ReferenceEquals(arrA, arrB) = True
默认 int      = 0
默认 string 是 null = True
默认 bool     = False
默认 double   = 0
默认 DateTime = 0001-01-01 00:00:00
s1 == s2             : True
ReferenceEquals      : False
ReferenceEquals(s1,s3): True
拼接后 s1 = abc, s4 = abc!
double  0.1+0.2 = 0.30000000000000004
decimal 0.1+0.2 = 0.3
double == 0.3   = False
sizeof(int)     = 4
sizeof(long)    = 8
sizeof(double)  = 8
sizeof(decimal) = 16
sizeof(char)    = 2
sizeof(bool)    = 1
t1 = 2026-01-01, t2 = 2026-01-02
boxed = 42, type = Int32
```

## 逐段拆解

### 类型就是一份内存布局说明

**值类型（value type）**的变量自己装着数据，包括 `int`、`long`、`double`、`decimal`、`char`、`bool`、`DateTime`、所有 `struct` 和 `enum`。改副本 `b` 不会动到 `a`，所以实验 1 打印出 `a = 1, b = 2`。

**引用类型（reference type）**的变量只装一个地址，数据放在堆上，包括 `class`、`string`、数组、接口和委托（把方法当值传的类型）。改 `arrB[0]` 会把 `arrA[0]` 一起改掉，实验 2 打出的两个值都是 `2`。

| 类型 | 大小 | 范围或精度 |
| --- | --- | --- |
| `bool` | 1 字节 | `true` / `false` |
| `char` | 2 字节 | 一个 UTF-16 码元，`'\u0000'` 到 `'\uFFFF'` |
| `int` | 4 字节 | -2,147,483,648 到 2,147,483,647 |
| `long` | 8 字节 | 约 ±9.2 × 10^18 |
| `float` | 4 字节 | 约 7 位有效数字 |
| `double` | 8 字节 | 约 15 到 17 位有效数字 |
| `decimal` | 16 字节 | 28 到 29 位有效数字，±7.9 × 10^28 |

`int` 就是「32 位有符号整数」这份具体布局，实验 6 打出的 `sizeof(int) = 4` 就是它的字节数。写 `int x = 1;`，编译器直接在栈帧里留 4 个字节写进 `1` 的补码，不创建对象，也不调用分配器。

`string` 是引用类型，但有一堆特权：`==` 重载成比较内容，相同字面量会被合并复用（驻留，intern），`+` 重载成拼接。实验 4 里 `s1 == s2` 打出 `True`，`ReferenceEquals` 却打出 `False`，说明两个内容相同的字符串可以是两个不同的对象。

### 赋值就是位复制

实验 1 里 `b = a` 把 `a` 的 4 个字节复制到 `b` 里，之后两块内存互不相干，改 `b = 2` 后 `a` 还是 `1`。实验 2 里 `arrB = arrA` 同样按位复制，只是在 64 位进程里复制的是 8 字节的**地址**，所以 `ReferenceEquals(arrA, arrB)` 打出 `True`。

```text
栈帧（Main）                      堆
┌──────────────┐          ┌──────────────────────┐
│ a        1   │          │  数组对象            │
│ b        2   │          │  Length = 1          │
├──────────────┤          │  [0] = 2             │
│ arrA  [0x7f] ┼─────────>│  （arrA 和 arrB      │
│ arrB  [0x7f] ┼─────────>│    指向同一个对象）  │
└──────────────┘          └──────────────────────┘
```

`arrB[0] = 2` 改的是堆上唯一那份数组数据，屏幕上 `arrA[0]` 和 `arrB[0]` 一起变成 `2`。「引用」不是 C++ 的别名，它就是一个普通的值，只不过刚好存着地址。执行 `arrB = new int[5]` 后，只有 `arrB` 改指新数组，`arrA` 依然指着原来的 `arrA[0] = 2`，第五章讲参数传递时会再用到这条规则。

### 默认值：字段有，局部变量没有

`Holder` 没写构造函数，实验 3 却打出了 `0`、`False`、`True`（`null`）和 `0001-01-01`。这是**运行时分配对象时把整块内存清零**的结果。`new` 完一块内存全部填 0，所有值类型的零值和所有引用的 `null` 都来自这一个动作。

| 类型 | 默认值 |
| --- | --- |
| 数值类型 | `0` |
| `bool` | `false` |
| `char` | `'\0'`（码点 0） |
| 引用类型 | `null` |
| `struct` | 每个字段各自取默认值 |
| `DateTime` | `0001-01-01 00:00:00`（ticks 为 0） |

局部变量没这个待遇。方法里的 `int i;` 不会自动清零，因为栈帧是复用的，那块内存里可能留着上一次调用的字节。C# 用**确定赋值（definite assignment）**堵住这个洞，读取未赋值的局部变量直接编译失败。

```text
error CS0165: 使用了未赋值的局部变量“i”
```

编译器在编译期做数据流分析，确认所有能走到这一行的路径都给变量赋过值，否则直接拒绝编译，报上面的 `CS0165`。C# 因此不会读到栈上残留的垃圾，代价是你必须显式写 `int i = 0;`。这条规则只管局部变量，字段、数组元素、`out` 参数各有各的规则。

### `string`：引用类型，值语义

`s1 == s2` 是 `True`，因为 `string` 重载了 `==`，比内容。`ReferenceEquals(s1, s2)` 是 `False`，因为 `new string(char[])` 造了新对象。`ReferenceEquals(s1, s3)` 是 `True`，因为 `s3 = s1` 复制的是地址。

`string s4 = s1 + "!"` 跑完后，屏幕打出 `s1 = abc, s4 = abc!`，`s1` 没变。`+` 和 `ToUpper()`、`Replace()`、`Substring()` 都一样，全返回新对象，一个字节都不改原来的。这样字符串可以安全地被多线程共享、被驻留复用，代价是循环里拼接会不断分配：

```csharp
string result = "";
for (int i = 0; i < 1000; i++)
{
    result = result + i;   // 每次分配一个新字符串，旧的立刻变成垃圾
}
```

一千次迭代分配一千个对象，前 999 个都没人用，数据量一大就是性能事故。`StringBuilder` 在第二十九章讲，现在只要知道 **`string` 的每次「修改」都是在堆上新分配一个对象**。

::: pitfall
**别依赖字面量的驻留行为。**

```csharp
string s = "abc";
string t = "abc";
Console.WriteLine(object.ReferenceEquals(s, t));   // True
```

真实输出是 `True`，因为编译器把同一个字面量合并成一个对象，运行时还会放进驻留池。但这只是优化，**不是语言保证**。从配置文件读进来的 `"abc"`、从网络收到的 `"abc"`、`new string(...)` 造出来的 `"abc"` 都不是同一个对象。用 `ReferenceEquals` 判断字符串相等，就是在赌实现细节。
:::

### `decimal` 与 `double`：两个不同的 0.1

```text
double  0.1+0.2 = 0.30000000000000004
decimal 0.1+0.2 = 0.3
```

`double` 是 IEEE 754 双精度浮点，用二进制分数存小数。`0.1` 在二进制里无限循环，存不下只能近似，所以 `0.1 + 0.2` 打出 `0.30000000000000004`，`d == 0.3` 变成 `False`。

`decimal` 是 128 位**十进制**浮点，内部存「一个整数 + 一个 10 的幂次」，`0.1m + 0.2m` 精确打出 `0.3`。代价是 `decimal` 走软件实现，比 `double` 的硬件指令慢一个数量级，范围也小得多。

选哪个只看一件事，**这个数是不是钱，或者是不是人输入的十进制数**。金额、利率、税率用 `decimal`；物理量、坐标、统计用 `double`；`float` 留给显存、图形 API 和序列化格式。`0.1m` 那个 `m` 是字面量后缀，没有它 `0.1` 默认是 `double`，`decimal m = 0.1;` 直接编译失败。

### `sizeof`：编译器知道的大小

`sizeof(int)` 不需要写进 `unsafe`（允许操作裸指针的不安全代码块）。C# 规定 `sizeof` 对一组内建类型在安全代码里合法：`sbyte`、`byte`、`short`、`ushort`、`int`、`uint`、`long`、`ulong`、`char`、`float`、`double`、`bool`、`decimal`。它们的布局由运行时规范固定，编译器直接给常量。`sizeof(DateTime)` 不行，因为 `DateTime` 是 `struct`，布局由实现自由决定，必须进 `unsafe` 才能问。

还有个跨语言调用的坑，`sizeof(bool)` 是 1，但调用 C/C++ 动态库（P/Invoke）做内存封送（marshalling）时，`bool` 默认按 Windows API 的 4 字节 `BOOL` 传。CLR 管理的托管内存和 C 语言的原生内存不是一套规则。

### 装箱：值类型被塞进对象里

`object boxed = 42;` 会触发**装箱（boxing）**，编译器在堆上分配一个新对象，把 `42` 复制进去，再把地址交给 `boxed`。一次装箱就是一次堆分配加一次内存复制，循环里装箱是经典性能杀手。取回原值叫**拆箱（unboxing）**，必须显式写 `(int)boxed`；如果写成 `(long)boxed`，运行时直接抛 `InvalidCastException`。

实验 8 里 `boxed.GetType().Name` 打出 `Int32` 而不是 `Object`，因为堆上的盒子记得自己装着什么类型。第十二章会从 `object` 讲到泛型，说明泛型怎么免掉这些装箱。

::: deep
**「值类型在栈上」是一句不完整的话。**

值类型住在**它被声明的地方**。局部变量 `int i` 在栈帧里，类的字段 `public int X;` 在堆上那个对象内部。数组元素连续排在堆上的数组对象里，`struct` 的字段直接嵌在 struct 里，没有额外指针。比如实验 3 里 `Holder` 的 `Number` 和 `When` 都是值类型，但住在堆上，所以 `new Holder()` 清零堆内存时，屏幕上它们一起变成 `0` 和 `0001-01-01`。

`class Order { public decimal Total; }` 里的 `Total` 是值类型，同样住在堆上。两个变量指向同一个 `Order` 对象，改一个变量的 `Total`，另一个变量读到的 `Total` 也会跟着变。把它说成「在栈上」会让你算错内存。

栈和堆的核心区别在**生命周期由谁管**。栈帧随方法返回立刻消失，方法里的 `int a` 出了大括号就彻底没了；堆对象由垃圾回收器（GC）回收，只要 `arrA` 或 `arrB` 还指着那个 `int[]`，数组就一直活着。值类型本身不进 GC，跟着宿主一起生灭。

有两个例外会改写变量住处：lambda 捕获的局部变量会被搬到堆上的闭包对象里（第二十章），`async` 方法里的局部变量会被搬到状态机里（第二十二章）。方法返回后再调用这个 lambda，它依然能读到原局部变量的值，靠的就是这步搬家。
:::

### 另一种写法：以为 `DateTime` 能被改

```csharp
DateTime d = new DateTime(2026, 1, 1);
d.AddDays(1);
Console.WriteLine(d.ToString("yyyy-MM-dd"));
```

```text
2026-01-01
```

`AddDays` 返回一个新的 `DateTime`，它没有、也不可能修改 `d`，因为 `d` 只是 8 个字节的值。正确写法是把返回值接住：`d = d.AddDays(1);`

**不可变类型的「修改」方法都返回新值，必须重新赋值**，`string.Replace`、`DateTime.AddDays`、`decimal.Round` 全都如此。忘写赋值不会抛异常也没有警告，就像上面那样，屏幕照旧打出 `2026-01-01`。

`DateTime` 内部就是一个 64 位整数，占 8 字节，跟 `long` 一样大。它的高 2 位用来存 `Kind`（本地时间、UTC、未指定），低 62 位存从 `0001-01-01` 起算的 tick 数（100 纳秒一个 tick），什么时区都没存。

## 坑

::: pitfall
**整数除法会静默丢小数。**

```csharp
int total = 7;
int count = 2;
double avg = total / count;   // 3，不是 3.5
```

`total / count` 两个操作数都是 `int`，运算符先按 `int` 算出 `3`，然后才隐式转成 `double`。转换发生在**除法之后**，小数已经没了。修法是把其中一个操作数变成浮点：`(double)total / count`。第三章会从运算符的角度再讲一遍。
:::

::: pitfall
**`int` 溢出是静默的。**

```csharp
int max = int.MaxValue;
int next = max + 1;
Console.WriteLine(next);      // -2147483648
```

C# 默认不做整数溢出检查（`unchecked` 上下文），`int` 加法溢出就回绕到最小值，不抛异常、不报警告，多少钱的累加都可能在这一步变成负数。更隐蔽的是，**常量表达式**走另一套规则，`int x = 2147483647 + 1;` 在编译期就算出来了，直接报 `CS0220` 编译失败。所以「溢出会被发现」只在常量上成立，变量上完全不成立。
:::

::: pitfall
**`new` 一个 struct 不等于「调用构造函数」。**

`new DateTime()` 等价于类型默认值 `default(DateTime)`，也就是全零，因为 `DateTime` 自己没写无参构造函数。C# 10 之前自定义 struct 不允许声明无参构造函数，`new MyStruct()` 永远全零；C# 10 起允许自己写无参构造函数。

```csharp
struct Point
{
    public int X;
    public int Y;

    public Point()
    {
        X = -1;
        Y = -1;
    }
}
```

这时 `new Point()` 得到 `-1`，而 `default(Point)` 依然是 `0`。同一个类型，两种「空值」，这是 C# 里少数几个真正反直觉的地方。「`new` 一个 struct 不分配堆内存」这一点永远成立。

`new int[3]` 分配的是堆上的**数组对象**，不是 3 个独立的 `int`。元素会被清零，数组对象本身还带对象头（同步块索引和方法表指针）以及长度字段，总大小比 12 个字节大不少。
:::

## 收束

判断一个变量住在哪，分两步看。先看类型，`int`、`decimal`、`DateTime`、`struct` 是值类型，`class`、`string`、数组、委托是引用类型。再看声明位置，局部变量和参数在栈帧里，类的字段在堆上那个对象里，数组元素在堆上那个数组里。

**值类型赋值复制数据，引用类型赋值复制地址。** 这一条就能解释 `int b = a`、`int[] b = a`、参数传递、返回值，以及后面所有的「为什么改了这个那个也变了」。

::: recap
C# 用类型声明把内存语义写死了。值类型的变量直接装着数据，引用类型的变量装着地址。`=` 永远只复制那几个字节，所以复制 `int` 得到独立的值，复制 `int[]` 得到指向同一对象的两个引用。

`string` 是引用类型但有值语义，靠的是不可变性加 `==` 重载；`decimal` 和 `double` 是两套完全不同的数，钱用 `decimal`，物理量用 `double`。字段被运行时清零，局部变量必须显式赋值，这两条合起来保证 C# 里不存在「读到垃圾内存」。

看到一个变量，别只问它是值类型还是引用类型，直接问它住在哪、谁负责释放。第二章立下的这个问题，会一直跟到第二十九章。
:::

## 练习

1. 把实验 1 的 `int` 换成 `Holder`，写 `Holder h2 = h;` 然后 `h2.Number = 99;`，打印 `h.Number`。解释为什么结果和 `int` 不一样。
2. 给 `Holder` 加一个 `public int[] Tags;` 字段，给两个 `Holder` 变量赋值后再改数组元素，画出此时栈、堆上有几个对象。
3. 用 `decimal` 和 `double` 各算一次 `1.0 / 3.0 * 3.0`（`decimal` 版记得给数字加 `m` 后缀），把结果打印出来。`double` 得到 `1`，`decimal` 得到 `0.9999999999999999999999999999`，想想为什么号称精确的 `decimal` 反而没得到 `1`。
4. 写一个循环，把 `int` 从 `int.MaxValue - 3` 开始每次加 1 打印五次。观察符号翻转的位置，然后用 `checked` 包住加法，看它在哪里抛异常。
