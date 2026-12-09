---
title: 17. 异常：错误也是契约
---

# 17. 异常：错误也是契约

上一章的事件处理器里，你写了 `if (handler != null)`，那是在处理「可能没有」。这一章处理另一种可能：方法被调用时，**可能做不到它承诺的事**。返回值加判空能解决前者，后者需要一种机制，让「做不到」无法被悄悄忽略。

## 问题

失败有两种，混在一起是大部分错误处理代码写烂的原因。

第一种是**可预期的失败**。用户在输入框里敲了 `"abc"`，你要转成 `int`。这是输入校验的日常，调用方知道它可能发生，也能当场提示重输。

第二种是**不可预期的失败**。磁盘满了、数据库连接断了、文件被别人锁着。调用方通常没法就地修复，它需要的是停下来，把这件事报上去，让能做决定的那一层处理。

把第一种也做成异常，一次用户打错字就要构造异常、抓栈追踪、展开栈，而这可能每三次输入就发生一次。更糟的是，「校验」和「意外」写成了同一个形状，读代码的人分不清哪条路径是常态。

C# 的分工是：**可预期、调用方能就地处理的失败，用返回值；不可预期、需要向上报的失败，用异常。**

## try / catch / finally 的顺序

先把顺序钉死。同一个方法跑两条路径：正常结束，和抛出后被捕获。

```csharp
using System;

public class Program
{
    static void Run(int mode)
    {
        try
        {
            Console.WriteLine("[1] try 开始");
            if (mode == 1) { throw new InvalidOperationException("抛了"); }
            Console.WriteLine("[2] try 正常结束");
        }
        catch (InvalidOperationException ex)
        {
            Console.WriteLine("[2] catch: " + ex.Message);
        }
        finally
        {
            Console.WriteLine("[3] finally");
        }
        Console.WriteLine("[4] try 之后");
    }

    static void Main()
    {
        Console.WriteLine("=== 正常路径 ===");
        Run(0);
        Console.WriteLine("=== 抛出并被捕获 ===");
        Run(1);
    }
}
```

```text
=== 正常路径 ===
[1] try 开始
[2] try 正常结束
[3] finally
[4] try 之后
=== 抛出并被捕获 ===
[1] try 开始
[2] catch: 抛了
[3] finally
[4] try 之后
```

两条路径里，`finally` 都在 `[4]` 之前执行。规则有三条：

1. **`finally` 在栈正常展开时执行。** 正常结束、`catch` 处理完、异常被外层接住前的每一层，都会跑 `finally`。但如果异常一路穿出 `Main` 没人接，.NET 运行时直接打印 `Unhandled exception` 并终止进程，沿途 `finally` 不保证执行。所以绝不能靠 `finally` 去保存关键业务数据。
2. **`catch` 只接它匹配的类型。** 不匹配就跳过，异常继续往外找能接住它的 `catch`，找到后沿途的 `finally` 依次执行。如果外层一直没人接，程序直接打印 `Unhandled exception` 退出。
3. **`catch` 按书写顺序匹配，必须从具体到宽泛。** `FileNotFoundException` 继承 `IOException`，后者继承 `Exception`。把 `catch (Exception)` 写在最前，后面两行成了死代码，编译器直接报 `error CS0160`（前面的 `catch` 子句已捕获此类型或超类型的所有异常）。

`catch (Exception) { }` 是另一个常见错误。它把 `NullReferenceException`、`OutOfMemoryException` 和你代码里的 bug 全接住，然后什么也不做。程序带着损坏的状态继续跑，错误拖到几百行之后，以完全不相干的异常爆出来，日志里根本找不到源头。

## throw 与 throw ex

异常对象里最有价值的信息是栈追踪（stack trace）：从哪一行开始，一路经过哪些方法。重新抛出有两种写法，结果完全不同。

```csharp
using System;

public class Program
{
    static void Level3()
    {
        throw new InvalidOperationException("底层出错");
    }

    static void Rethrow(bool reset)
    {
        try
        {
            Level3();
        }
        catch (InvalidOperationException ex)
        {
            if (reset) { throw ex; }
            throw;
        }
    }

    static void Main()
    {
        Console.WriteLine("=== throw ex ===");
        try { Rethrow(true); }
        catch (Exception ex) { Console.WriteLine(ex.StackTrace); }

        Console.WriteLine("=== throw ===");
        try { Rethrow(false); }
        catch (Exception ex) { Console.WriteLine(ex.StackTrace); }
    }
}
```

```text
=== throw ex ===
   at Program.Rethrow(Boolean reset) in E:\work\Program.cs:line 18
   at Program.Main() in E:\work\Program.cs:line 26
=== throw ===
   at Program.Level3() in E:\work\Program.cs:line 7
   at Program.Rethrow(Boolean reset) in E:\work\Program.cs:line 14
   at Program.Main() in E:\work\Program.cs:line 30
```

`throw ex;` 把 `ex` 当成新异常抛出，栈追踪被重置成从当前行开始，`Level3` 那一帧永远丢了。打印出来的第一行停在 `throw ex`，真正的案发现场不见了。

`throw;` 不带对象，继续抛出当前正在处理的异常，运行时保留原始栈追踪，只追加一帧。

编译器会报 `warning CA2200: 再次引发捕获到的异常会更改堆栈信息`，别关掉它。需要补充上下文时，把原始异常包进新异常的 `InnerException`，不要直接 `throw ex`。

## 自定义异常

业务错误应该有自己的类型，调用方才好 `catch (InsufficientFundsException)`，而不是解析错误消息的字符串。

```csharp
using System;

public class InsufficientFundsException : Exception
{
    public InsufficientFundsException() : base("余额不足") { }
    public InsufficientFundsException(string message) : base(message) { }
    public InsufficientFundsException(string message, Exception inner) : base(message, inner) { }
}

public class Account
{
    private int _balance;

    public Account(int balance) { _balance = balance; }

    public void Withdraw(int amount)
    {
        if (amount > _balance) { throw new InsufficientFundsException("余额 " + _balance + " 不足以取出 " + amount); }
        _balance -= amount;
    }
}

public class Atm
{
    public void Pay(Account account, int amount)
    {
        try
        {
            account.Withdraw(amount);
        }
        catch (InsufficientFundsException ex)
        {
            // 加一层上下文，但把原始异常带上去
            throw new InsufficientFundsException("转账失败：账户资金不足", ex);
        }
    }
}

public class Program
{
    static void Main()
    {
        Account account = new Account(100);
        Atm atm = new Atm();

        try
        {
            atm.Pay(account, 500);
        }
        catch (InsufficientFundsException ex)
        {
            Console.WriteLine("消息: " + ex.Message);
            Console.WriteLine("内层: " + ex.InnerException.Message);
            Console.WriteLine("内层类型: " + ex.InnerException.GetType().Name);
        }
    }
}
```

```text
消息: 转账失败：账户资金不足
内层: 余额 100 不足以取出 500
内层类型: InsufficientFundsException
```

三个构造器分别对应三种场景。无参表示类型本身已说明问题，单参数用来写具体消息，带 `inner` 的用来包装底层异常。

`Atm.Pay` 用的是第三种：捕获底层异常，加一层业务上下文再重抛，同时保留原始异常。如果漏传 `ex`，只写 `throw new InsufficientFundsException("转账失败")`，排查时就只看得到这四个字，「余额 100 不足以取出 500」全没了。

`when` 是 C# 6 的异常筛选器（exception filter），写法是 `catch (IOException ex) when (ex.HResult == unchecked((int)0x80070020))`。`HResult` 是系统错误码，`0x20` 对应 Windows 的 `ERROR_SHARING_VIOLATION`（文件共享冲突）。条件为假时异常继续往后走，运行时根本没展开栈，栈追踪不受影响。用 `if` 加 `throw;` 也能做到，但那样会展开一次栈再重抛。

## finally 的边界

栈正常展开时，`finally` 都会跑完，哪怕 `try` 里已经 `return`。但遇到四种情况它不保证执行：未捕获异常穿出 `Main`、`Environment.FailFast`、进程被外部杀掉、栈溢出。

Java 允许 `try { throw ...; } finally { return 42; }`，这个 `return` 会把正在传播的异常吞掉，方法照常返回 42。C# 直接拒绝编译，报 `error CS0157: 控制流不能从 finally 子句中离开`，把静默吞异常变成了编译错误。

同样的坑，`finally` 里还能用 `throw` 挖出来：

```csharp
using System;

public class Program
{
    static int Wrapped()
    {
        try
        {
            throw new InvalidOperationException("原始异常");
        }
        finally
        {
            throw new ApplicationException("finally 里的新异常");
        }
    }

    static void Main()
    {
        try
        {
            Wrapped();
        }
        catch (Exception ex)
        {
            Console.WriteLine("最终捕获到: " + ex.GetType().Name);
            Console.WriteLine("消息: " + ex.Message);
            Console.WriteLine("原始异常还在吗: " + (ex.InnerException != null));
        }
    }
}
```

```text
最终捕获到: ApplicationException
消息: finally 里的新异常
原始异常还在吗: False
```

原始异常彻底消失，连 `InnerException` 都没有，调用方最终只看得到 `ApplicationException`。所以 `finally` 里只做清理，不写业务逻辑，不抛新异常。清理本身也可能失败（比如关连接时网络断了）。那种情况要么吞掉并记日志，要么用 `try/catch` 包住，别让清理异常盖住真正的错误。

## 异常的成本

抛一个异常，运行时要在堆上构造异常对象并收集当前栈帧链。读取 `StackTrace` 时，还要把每帧的方法名、文件名和行号拼成字符串。栈越深越贵。

和返回一个 `bool` 比，构造栈追踪在微秒级，普通方法返回在纳秒级，差**三到四个数量级**。每秒调用一百万次的循环里，拿异常判断字符串是不是数字会把性能拖垮。用户点一次才触发的操作，这点开销可以忽略。某个异常如果每秒发生几千次，它已经是正常业务分支，该换成返回值。

标准库自己就是这么分的。`int.Parse` 输入非法时抛 `FormatException`，`int.TryParse` 返回 `bool`：

```csharp
using System;

public class Program
{
    static int Divide(int a, int b)
    {
        return a / b;
    }

    static bool TryDivide(int a, int b, out int result)
    {
        if (b == 0) { result = 0; return false; }
        result = a / b;
        return true;
    }

    static void Main()
    {
        try
        {
            Console.WriteLine("结果: " + Divide(10, 0));
        }
        catch (DivideByZeroException ex)
        {
            Console.WriteLine("捕获: " + ex.GetType().Name);
            Console.WriteLine("消息: " + ex.Message);
        }

        int result;
        bool ok = TryDivide(10, 0, out result);
        Console.WriteLine("TryDivide(10, 0): " + ok + " / " + result);
    }
}
```

```text
捕获: DivideByZeroException
消息: Attempted to divide by zero.
TryDivide(10, 0): False / 0
```

选择标准只有一句：**调用方能否预期并就地处理这次失败。**

- 除以零在 `TryDivide` 的调用方眼里可能发生、也能就地处理，返回 `false`。
- 除数从配置文件里读出来，为 0 说明配置坏了、当前这层修不了，抛 `DivideByZeroException` 让启动流程失败。
- 同一个操作可以有两副面孔：`Divide` 给「除数为 0 是编程错误」的场景，`TryDivide` 给「除数为 0 是输入之一」的场景。标准库两种都提供，选哪个取决于契约。

`TryDivide` 这种形状叫 Try 模式（Try pattern）：返回 `bool` 表示成功，结果通过 `out` 带出。`out` 只保证被调方返回前一定写过这个变量，并不阻止调用方忽略 `bool` 直接读 `result`。Try 模式的安全性靠约定和代码审查，不靠编译器。真想让忽略变难，得返回一个必须检查的类型（比如带 `IsSuccess` 的对象），第 24 章的可空性也是同类思路。

## 坑

::: pitfall 三个不该做的动作
**包装时丢掉内部异常。** `catch (IOException) { throw new InvalidOperationException("保存失败"); }` 会让日志里只剩光秃秃一句「保存失败」，文件路径、`HResult` 和出错行全丢了。正确写法是 `new InvalidOperationException("保存失败", ex)`。

**把异常当返回值用。** `try { return DoSomething(); } catch (Exception) { return null; }` 让调用方拿到 `null`，分不清没有值还是出错了。下一行解引用时，程序会在离现场很远的地方抛 `NullReferenceException`，错误换了位置也换了类型。

**`catch (NullReferenceException)`。** 它永远是代码里的 bug，无法恢复。接住它等于把程序写错了当成正常分支，bug 继续留在代码里。让它直接炸在案发现场。
:::

## 收束

::: recap
正常返回或异常被接住时，`finally` 都会在离开 `try` 前执行；`catch` 只接匹配的类型且必须从具体到宽泛。重新抛出用 `throw;`，`throw ex;` 会丢掉案发现场；包装异常必须带 `inner`；`when` 让你在展开栈之前筛选。

判断标准只有一条：调用方能否预期并处理。能就用返回值（Try 模式），不能就抛异常。下一章看 `finally` 最典型的用途：释放资源。
:::

## 练习

1. 给 `TryDivide` 加一个 `TryParseInt(string text, out int value)`，用 `int.TryParse` 实现，再对比同样输入下 `int.Parse` 的代码形状。
2. 写一个 `ConfigException : Exception`，三个构造器齐全。读取不存在的配置文件时捕获 `FileNotFoundException` 并包装，打印 `InnerException` 的完整类型名。
3. 把 `catch` 的顺序改成 `Exception` 在最前，编译一次，读一遍编译器给出的错误。
