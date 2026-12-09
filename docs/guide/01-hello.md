---
title: 1. 一个程序的最小构成
---

# 1. 一个程序的最小构成

你面前有一个空文件夹，和一个装了 .NET SDK 的终端。目标是让屏幕上出现一行字。

在别的语言里，这往往是一行 `print("hi")`。C# 里也能写成一行，但外壳会被编译器藏起来。这一章不藏，我们把完整代码硬写出来，再逐个字问：「你在这里干什么？」

## 问题

一个 `.cs` 文件不是程序。它是一段文本，CPU 看不懂。中间必须有人把它翻译成机器码，还要有人决定「从哪条指令开始执行」。

这两件事分别由编译器和运行时负责。它们干活前都需要约定：从哪个方法开始、方法叫什么、参数从哪来、代码怎么组织名字、最后打成几个文件发出去。

C# 把这些约定写进了语法。你写 `class Program` 和 `static void Main`，是在向工具链回答上面那几个问题。看不懂这些约定，后面就会被各种现象卡住：改了代码跑起来还是旧的、同一个项目里放了两个 `Main` 就编译不过、`args` 里为什么没有程序名。

## 裸机写法

先建一个控制台项目。两个文件就够。

```xml
<!-- hello.csproj -->
<Project Sdk="Microsoft.NET.Sdk">

  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <TargetFramework>net10.0</TargetFramework>
    <ImplicitUsings>disable</ImplicitUsings>
    <Nullable>disable</Nullable>
  </PropertyGroup>

</Project>
```

```csharp
// Program.cs
using System;

namespace Hello
{
    class Program
    {
        static int Main(string[] args)
        {
            Console.WriteLine("Hello, C#.");
            Console.WriteLine("args.Length = " + args.Length);

            for (int i = 0; i < args.Length; i++)
            {
                Console.WriteLine("args[" + i + "] = " + args[i]);
            }

            return 7;
        }
    }
}
```

这里把 `ImplicitUsings` 关掉了。默认模板会生成一个隐藏文件，里面写着 `global using System;` 之类的几行，让你以为 `Console` 天生就在手边。关掉之后，`using System;` 必须手写，你才看得到它。

`Nullable` 也先关掉。可空引用类型是编译器的一层静态分析，和这一章要讲的骨架无关。开着它只会让后面几章的示例多出一堆警告，干扰视线，第二十四章再专门讲。

运行：

```bash
dotnet run
dotnet run -- one two
```

```text
Hello, C#.
args.Length = 0

// 带参数的那次
Hello, C#.
args.Length = 2
args[0] = one
args[1] = two
```

## 逐行拆解

### `using System;`

它不引入库，也不加载 DLL，只把**名字查找的范围放宽**。没有它，你必须写 `System.Console.WriteLine`；有了它，直接写 `Console.WriteLine`。

这个作用只发生在编译期，产出的中间代码（IL）里没有任何 `using` 的痕迹。写一个用不到的 `using System.Text;` 再删掉，编译结果一个字节都不变。运行时的程序集加载和 `using` 无关，它由你实际用到了哪个类型的哪个成员决定，发生在方法第一次被即时编译（JIT）的时候。

两个命名空间里各有一个同名类，你把两个都 `using` 了，再直接写类名，编译器就会报「不明确的引用」。它在两个候选之间没法拍板，跟加载顺序无关。

### `namespace Hello`

命名空间是**类型的名字前缀**，纯粹是命名机制。它不创建文件夹，不对应文件，不对应 DLL，不分配内存。

三件事可以同时成立：

- 一个文件里写两个 `namespace`，完全合法。
- `namespace Hello` 声明的类型，可以放在仓库根目录的任何 `.cs` 里。
- 两个不同的 DLL 里可以有同名命名空间的同名类型，只要不在同一个项目里同时引用。

命名空间只解决重名问题。没有它，全世界的库都得共享一张扁平名字表，`Timer` 只能有一个。有了它，`System.Threading.Timer` 和 `System.Timers.Timer` 可以共存，你在文件顶部选一个，另一个写全名。

编译器会把命名空间和类型名拼起来，得到**完全限定名（fully qualified name）**，也就是 `Hello.Program`。IL 里存的是这个全名。

### `class Program`

`class` 声明一个引用类型。`Program` 只是类型名，跟文件叫不叫 `Program.cs` 没关系，编译器不检查文件名。

`class` 内部的东西叫**成员（member）**：字段、方法、属性、构造函数。这一章只有一个成员，就是 `Main`。

一个类可以没有实例，也可以有无数个。入口方法所在的这个类，运行时一个实例都不会创建。

### `static`

`static` 表示这个成员挂在**类型**上，而不是某个**实例**上。

调用实例方法前必须先有对象，方法通过对象找到要操作的数据。调用静态方法只需要类型名，方法体里没有 `this`，访问不了任何实例字段，因为它不知道你指的是哪个实例。

`Main` 必须是 `static`。程序启动时还没有任何对象，也不会执行 `new Program()`。运行时（CLR）在元数据里找到 `Program`，再找到标记为入口的方法直接调用，整个过程不经过构造函数。

至于静态字段怎么初始化，编译器会把它们塞进一个隐形的静态构造函数里，在第一次碰到这个类型之前由运行时自动跑一遍，细节留到第六章再讲。

### `void`，或者不写 `void`

返回类型写 `void`，程序结束时操作系统拿到退出码 `0`。写 `int`，你返回的值就是退出码。上面代码返回 `7`。在 PowerShell 里跑：

```text
> dotnet run
Hello, C#.
> $LASTEXITCODE
7
```

bash 里是 `echo $?`，结果一样。这个数字是给**调用你程序的东西**看的：shell 脚本、CI、`docker run`、supervisor。约定 `0` 表示成功，非 `0` 表示失败，具体数字含义由你定。在 Unix 上进程退出码只有低 8 位有效，`return 256` 会变成 `0`；Windows 上是完整的 32 位，所以退出码别写大数。

### `Main(string[] args)`

名字 `Main` 是硬约定。编译器在生成入口点时会去找名为 `Main` 的方法。它接受四种签名：

```text
static void Main()
static int Main()
static void Main(string[] args)
static int Main(string[] args)
```

四种签名都是 `static`。`async Task Main` 也存在，但那是语法糖包装出来的，第二十二章再拆。

如果没有 `Main`，编译器报 `CS5001`（程序不包含适合于入口点的静态 `Main` 方法）。如果有两个，报 `CS0017`（程序定义了多个入口点）。后一种情况在控制台项目里很常见，比如从别处拷了一个带 `Main` 的 `Program.cs` 进来。

`args` 是操作系统命令行参数映射成的字符串数组，**不包含程序自身的名字**。你敲 `dotnet run -- one two`，`args` 就是两个元素。不传参数时它是长度为 0 的数组，不是 `null`，所以可以直接读 `args.Length`，不用判空。

想拿到包含程序名的完整命令行，用 `Environment.GetCommandLineArgs()`，它的第 0 个元素是 dll 路径。

### 为什么 `Console.WriteLine` 不用 `new`

`Console` 在 `System` 命名空间里，定义大致是这样：

```csharp
public static class Console
{
    public static void WriteLine(string value)
    {
        // 内部转交给 Console.Out
    }
}
```

`static class` 只能包含静态成员，在 IL 里是 `abstract sealed`，既不能实例化，也不能被继承。`WriteLine` 是静态方法，属于类型，调用时不需要对象。

`Console` 内部有一个 `TextWriter`，即 `Console.Out`，`WriteLine` 会把字符串转交给它。它默认包着标准输出流，也可以被替换，这是单元测试里捕获控制台输出的老办法。

你在别处还会见到 `Console.WriteLine($"a = {a}")`。字符串插值也是语法糖，编译器会把它变成一次格式化调用（.NET 6 之前是 `String.Format`，之后是 `DefaultInterpolatedStringHandler`）。这本书前十八章用 `+` 拼接，把「拼接」和「类型转换」摆在明面上。`+` 对 `int` 是加法，对 `string` 是拼接，中间那次 `int` 到 `string` 的转换是编译器插进去的。

::: deep
### 从 `.cs` 到一行输出

你看到的 `dotnet run` 背后至少有四步。

```text
 Program.cs
     │
     │  ① 编译期：Roslyn 把 C# 语法树翻成 IL
     ▼
 hello.dll  ── 元数据（有哪些类型、成员、签名）+ IL（类似汇编的栈式指令）
     │
     │  ② 启动：dotnet 读 hello.runtimeconfig.json，装载对应版本的运行时
     ▼
 CLR 加载 hello.dll，在元数据里找入口方法 Main
     │
     │  ③ 首次调用：JIT 编译器把 Main 的 IL 翻成本机指令，写进可执行内存
     ▼
 机器码（x86-64 / ARM64）
     │
     │  ④ 之后每次调用 Main
     ▼
 直接跳进那块已经编译好的内存，不再翻译
```

① 和 ③ 之间，**IL 不是机器码**。`.dll` 里没有任何一条 CPU 能直接执行的指令。它是平台无关的中间语言，同一个 `hello.dll` 因此能在 Windows、Linux、macOS 上跑。

`WriteLine` 第一次被调用时也要走一遍 ③。第一次调用比后面慢，就是因为 JIT 正在编译它。长驻服务需要「预热」，以及 .NET 提供 ReadyToRun 和 NativeAOT 这类提前编译方案，都是为了绕开这次冷启动编译。

至于 `Console.WriteLine` 内部的调用链：

```text
 Main 的 IL
   → Console.WriteLine(string)
     → Console.Out（一个 TextWriter 实例）
       → SyncTextWriter.WriteLine
         → StreamWriter 写进缓冲
           → FileStream.Write → 内核 write 系统调用
             → 终端
```

每一层都是一次方法调用，都会在调用栈上压一帧。你在调试器里看到的调用栈，就是这条链。
:::

## 另一种写法会怎样

初学者最容易写成这样：

```csharp
class Program
{
    void Main(string[] args)
    {
        Console.WriteLine("Hello");
    }
}
```

漏了 `static`。编译器只报一条错误 `CS5001`（程序不包含适合于入口点的静态 `Main` 方法）。这条报错有点误导，`Main` 明明在，只是它不是静态的。

如果你顺手把文件顶部的 `using System;` 也删了，还会多一条 `CS0103`（当前上下文中不存在名称 `Console`）。两条错误里 `CS5001` 才是病因，`CS0103` 只是名字找不到。读编译错误时要找第一个语义错误，不要顺着最后一条改。

### 目录树里到底有什么

`dotnet build` 之后，项目根下会多出两个目录。这是真实的产物，一个 `net10.0` 控制台项目：

```text
hello/
├─ hello.csproj
├─ Program.cs
├─ bin/
│  └─ Debug/net10.0/
│     ├─ hello.dll               ← 你的代码，IL + 元数据
│     ├─ hello.exe               ← Windows 上的启动器（apphost），不是你的代码
│     ├─ hello.pdb               ← 调试符号，行号映射
│     ├─ hello.deps.json         ← 依赖清单：运行时该去找哪些包
│     └─ hello.runtimeconfig.json ← 运行时配置：需要哪个版本的 .NET
└─ obj/
   └─ Debug/net10.0/
      ├─ hello.dll               ← 编译中间产物，最终被复制到 bin
      ├─ hello.AssemblyInfo.cs   ← 自动生成的程序集特性
      ├─ apphost.exe             ← 生成 hello.exe 的原料
      ├─ ref/hello.dll           ← 引用程序集，只有元数据没有 IL
      └─ ...nuget 缓存、编译输入哈希
```

`ImplicitUsings` 关掉后，`obj/` 里不再生成 `hello.GlobalUsings.g.cs`。那几行 `global using` 是模板替你省事的糖，关掉就没了。`bin/` 里有三个文件最常打交道：

- `hello.dll` 装着**你的代码**。它是 IL，不是机器码。
- `hello.deps.json` 是**依赖图**。运行时靠它知道去哪里找 `System.Text.Json` 之类的东西。少了它会启动失败。
- `hello.runtimeconfig.json` 是**运行时版本要求**。你可以手改它，让程序跑在另一个主版本上，这也是线上事故的常见来源。

`obj/` 和 `bin/` 都不该进版本控制，它们都是可以从 `.cs` 重新生成的派生物。凡是能被 `dotnet build` 重建的，就不该提交。

### 程序集是什么

`hello.dll` 就是一个**程序集（assembly）**，它同时承担三个角色：

1. **部署单位**：一个文件，拷贝过去就能用。
2. **版本单位**：它带自己的版本号（`1.0.0.0`），可以独立升级。
3. **类型边界**：访问修饰符 `internal`（仅对本程序集内部公开）的可见性以程序集为界。同一个程序集里的 `internal` 互相可见，跨程序集就看不见。

程序集里装的东西：IL 代码、元数据（类型和成员的定义表）、清单（自己的名字、版本、引用了谁）、可选的嵌入资源。

在现代 .NET 里，绝大多数情况下一个 csproj 对应一个程序集，需要时也可以用工具把多个程序集合并，只是很少有人这么干。

## 坑

::: pitfall
**改了代码，跑的却是旧 dll。**

`dotnet run` 会先 build 再跑，所以它一般是安全的。危险的是这两种：

```bash
dotnet build          # 编译失败，但你没看输出
dotnet bin/Debug/net10.0/hello.dll   # 手动跑，跑的是上一次成功编译的产物
```

第二种在 CI 脚本里特别常见：构建步骤失败了，但脚本用了 `;` 而不是 `&&` 串联，于是继续执行旧的 dll，测试全绿，测的却是上一版代码。

想强制全量重建：`dotnet build --no-incremental`，或者删掉 `obj/` 和 `bin/`。增量编译依赖文件时间戳，在网络盘、虚拟机快照、时钟回拨之后会判断失灵。
:::

::: pitfall
**`Main` 的返回值没人接。**

```csharp
class Program
{
    static int Main(string[] args)
    {
        return 1;
    }
}
```

这段代码返回值 `1`，但如果你在 IDE 里按 F5 跑，或者在终端里直接 `dotnet run` 而不检查退出码，那个 `1` 就消失了。CI 会把这次运行当成成功。

要让退出码真正起作用，调用方必须检查它：

```bash
dotnet run
if [ $? -ne 0 ]; then
  echo "构建或运行失败"
  exit 1
fi
```

`return 0` 和 `void Main` 的效果完全一样。选 `int` 的唯一理由是你打算让调用方区分不同的失败原因。
:::

## 收束

这一章的内容可以压成四层，后面每一章讲的东西都会挂在其中一层上：

| 层 | 你写的东西 | 它回答的问题 |
| --- | --- | --- |
| 命名空间 | `namespace Hello` | 这个名字归谁管，怎么避免重名 |
| 类型 | `class Program` | 数据和方法怎么打包成一个可命名的整体 |
| 成员 | `static int Main` | 这个类型有什么能力，怎么被调用 |
| 程序集 | `hello.dll` | 这些东西怎么被打包、定版、发出去 |

四层里没有「文件」。文件只是放代码的地方，编译器不关心它叫什么、放在哪。找不到某个类在哪个文件，通常是因为你在用文件系统的心智模型去找一个逻辑结构。

::: recap
一个 C# 程序的入口是一个名为 `Main` 的静态方法，它所在的类型会被运行时直接调用、不经过实例化。`using` 是编译期的名字查找开关，`namespace` 是类型的名字前缀，两者都不产生运行时行为。真正被打包和部署的东西是程序集，也就是 `bin/` 里那个装着 IL 的 `.dll`。

判断一个 C# 概念属于哪一层，看它对应哪一项就够了：名字（命名空间）、数据与行为的容器（类型）、可调用的单元（成员），还是可发布的文件（程序集）。
:::

## 练习

1. 把 `Main` 改成 `static void Main()`，删掉 `args` 的循环，确认还能编译运行。然后改回 `int`，让它在参数个数为 0 时返回 `1`，用 `echo $LASTEXITCODE` 验证。
2. 在同一个文件里加第二个类，放在 `namespace Hello.Internal` 里，从 `Main` 调用它的一个静态方法。确认：命名空间可以嵌套，且与文件夹无关。
3. 复制一份 `Program.cs` 成 `Program2.cs`，把里面的类名改成 `Program2` 但保留 `Main`。观察 `CS0017` 的完整报错，然后用 `dotnet build /p:StartupObject=Hello.Program` 指定入口，看它是否消失。
4. 打开 `bin/Debug/net10.0/hello.runtimeconfig.json`，把 `framework.version` 从 `10.0.0` 改成 `99.0.0`，再直接运行 `dotnet bin/Debug/net10.0/hello.dll`。读一遍那条 `You must install or update .NET to run this application`，这是线上最常见的启动失败之一。
