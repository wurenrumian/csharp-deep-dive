---
title: 18. using 与资源所有权
---

# 18. using 与资源所有权

上一章的 `finally` 只做了打印，这一章给它一个真正的用途。文件句柄、数据库连接、网络套接字、操作系统事件对象都归操作系统管，统称非托管资源（unmanaged resource）。GC 只盯托管堆，不知道 `FileStream` 背后攥着一个系统句柄，也不知道句柄什么时候该还。

## 问题

打开一个文件却忘了关，会发生什么？那个 `FileStream` 对象迟早会被 GC 回收，可能是一秒后，也可能是十分钟后。在那之前，操作系统层面的句柄一直有效。后果很具体：

- Windows 上，另一个进程打开同一个文件会失败，报「文件正被另一个进程使用」。
- 服务端跑一天，句柄数慢慢爬到上限，新的连接全部失败。
- 文件被锁着，你删不掉、改不了名。

GC 只知道这块内存还有没有人引用，不知道句柄该在哪一行还掉。什么时候释放是业务决定，只有写代码的人知道。所以 C# 用一个接口立下约定：这类对象用完必须显式释放。

## 裸机写法

`IDisposable` 只有一个方法 `Dispose()`。手写的释放版本，就是第 17 章的 `try/finally`：

```csharp
using System;
using System.IO;

public class Program
{
    static void WriteThenFail(string path)
    {
        FileStream fs = new FileStream(path, FileMode.Create, FileAccess.Write);
        try
        {
            byte[] data = new byte[] { 72, 105 };
            fs.Write(data, 0, data.Length);
            Console.WriteLine("写了 2 字节，然后中途出错");
            throw new InvalidOperationException("写了一半出事了");
        }
        finally
        {
            fs.Dispose();
            Console.WriteLine("finally 里已 Dispose，fs.CanWrite = " + fs.CanWrite);
        }
    }

    static void Main()
    {
        string path = "demo.txt";

        try
        {
            WriteThenFail(path);
        }
        catch (InvalidOperationException ex)
        {
            Console.WriteLine("外层捕获: " + ex.Message);
        }

        FileStream again = new FileStream(path, FileMode.Open, FileAccess.Write);
        Console.WriteLine("重新打开成功，说明句柄已经还给了操作系统");
        again.Dispose();
    }
}
```

```text
写了 2 字节，然后中途出错
finally 里已 Dispose，fs.CanWrite = False
外层捕获: 写了一半出事了
重新打开成功，说明句柄已经还给了操作系统
```

异常从 `try` 里抛了出去，`finally` 里的 `Dispose` 照样执行。已写进去的两字节会留在文件里，文件系统不会自动回滚。但句柄已经还给操作系统，所以 `Main` 能立刻重新打开这个文件。`Dispose` 之后 `fs.CanWrite` 变成 `False`，再往里写会立刻抛 `ObjectDisposedException`。

`Dispose` 必须放进 `finally`。如果写在 `try` 末尾，中间一抛异常就会跳过它，后面 `Main` 重新打开 `demo.txt` 时就会直接撞上 `IOException`（文件正被另一个进程使用）。

## 等价的 using

每写一个资源就套一层 `try/finally`，四行样板换一行业务代码，没人受得了。C# 1.0 就给了 `using` 语句：

```csharp
using System;
using System.IO;

public class Program
{
    static void Main()
    {
        string path = "demo.txt";

        // 等价写法：编译器展开成 try / finally
        using (FileStream fs = new FileStream(path, FileMode.Create, FileAccess.Write))
        {
            byte[] data = new byte[] { 72, 105 };
            fs.Write(data, 0, data.Length);
            Console.WriteLine("using 块内，fs.CanWrite = " + fs.CanWrite);
        }
        Console.WriteLine("出了 using 块，文件已经关掉");

        // 两个资源嵌套，后申请的写在下面，先释放
        using (FileStream source = new FileStream(path, FileMode.Open, FileAccess.Read))
        using (FileStream copy = new FileStream("copy.txt", FileMode.Create, FileAccess.Write))
        {
            copy.WriteByte((byte)source.ReadByte());
            Console.WriteLine("复制了第一个字节");
        }
        Console.WriteLine("copy.txt 大小: " + new FileInfo("copy.txt").Length + " 字节");
    }
}
```

```text
using 块内，fs.CanWrite = True
出了 using 块，文件已经关掉
复制了第一个字节
copy.txt 大小: 1 字节
```

`using (T x = ...) { ... }` 的展开是：

```csharp
// 近似还原：x 就是括号里 new 出来的那个对象
Stream x = new FileStream("demo.txt", FileMode.Create);
try { x.WriteByte(72); }
finally { if (x != null) { x.Dispose(); } }
```

`Dispose` 之前带判空，括号里的表达式算出来是 `null` 也不会抛 `NullReferenceException`。变量在 `using` 块外不可见，出了花括号就一定已经释放。

嵌套时 `using` 可以不写花括号，两个叠在一起就是两层 `try/finally`，释放顺序**后进先出**：内层的 `copy` 先释放，外层的 `source` 后释放。你总是先关掉「依赖别人的」那个。

C# 8 的 `using var fs = new FileStream(...);` 更短，但释放点变成「作用域结束」，你不再一眼看得出文件在哪一行关掉。本书把它算作后续语法糖，现在先手写 `using (...)`。

## 自己实现 IDisposable

`FileStream` 已经实现了 `IDisposable`，你只是调用者。轮到你写一个需要清理的类时，形状是这样的：

```csharp
using System;
using System.IO;

public class TempFile : IDisposable
{
    private readonly string _filePath;
    private bool _disposed;

    public TempFile(string name)
    {
        _filePath = Path.Combine(Path.GetTempPath(), name);
        File.WriteAllText(_filePath, "临时内容");
    }

    public string FilePath
    {
        get { return _filePath; }
    }

    public void Dispose()
    {
        if (_disposed) { return; }
        if (File.Exists(_filePath)) { File.Delete(_filePath); }
        _disposed = true;
        Console.WriteLine("TempFile.Dispose: 已删除 " + Path.GetFileName(_filePath));
    }
}

public class Program
{
    static void Main()
    {
        TempFile tmp = new TempFile("cs-book-temp.txt");
        try
        {
            Console.WriteLine("创建: " + Path.GetFileName(tmp.FilePath));
            Console.WriteLine("存在: " + File.Exists(tmp.FilePath));
        }
        finally
        {
            tmp.Dispose();
        }

        Console.WriteLine("Dispose 之后存在: " + File.Exists(tmp.FilePath));
        // 幂等：再调一次什么也不做
        tmp.Dispose();
    }
}
```

```text
创建: cs-book-temp.txt
存在: True
TempFile.Dispose: 已删除 cs-book-temp.txt
Dispose 之后存在: False
```

`Dispose` 必须**幂等**（idempotent），调用一次和调用十次效果一样，都不抛异常。`using` 块结束会调一次，`finally` 或测试清理代码可能再调一次。如果类持有底层句柄又没加 `_disposed` 保护，重复释放会撞上 `ObjectDisposedException` 或 `IOException`（句柄已关闭）。清理动作绝不该变成新的错误源。

`TempFile` 没有写终结器（finalizer，GC 回收对象前自动调用的清理方法，写法是 `~类名()`）。它只用托管 API，没有直接持有非托管资源，GC 会正常回收对象本身。实现 `IDisposable` 不等于需要终结器。

## 标准的 Dispose 模式

只包一层别人的 `IDisposable`，`Dispose` 里调一下内层就够了。但如果你**直接持有**一个裸的非托管句柄，GC 回收对象时不会调用 `Dispose`，句柄就漏了。这时需要一个终结器兜底：

```csharp
using System;
using System.IO;

public class ResourceHolder : IDisposable
{
    private FileStream _stream;
    private bool _disposed;

    public ResourceHolder(string path)
    {
        _stream = new FileStream(path, FileMode.Create, FileAccess.Write);
        Console.WriteLine("构造: 文件已打开");
    }

    public void Write(byte[] data)
    {
        if (_disposed) { throw new ObjectDisposedException("ResourceHolder"); }
        _stream.Write(data, 0, data.Length);
    }

    public void Dispose()
    {
        Dispose(true);
        GC.SuppressFinalize(this);
    }

    protected virtual void Dispose(bool disposing)
    {
        if (_disposed) { return; }
        if (disposing)
        {
            // 只有显式释放时才能碰托管对象
            if (_stream != null) { _stream.Dispose(); _stream = null; }
            Console.WriteLine("Dispose(true): 托管资源已释放");
        }
        else
        {
            Console.WriteLine("Dispose(false): 终结器线程，不能碰托管对象");
        }

        _disposed = true;
    }

    ~ResourceHolder()
    {
        Dispose(false);
    }
}

public class Program
{
    static void LeakOne()
    {
        // 不 Dispose，出了方法就再也拿不到它
        ResourceHolder leaked = new ResourceHolder("leaked.txt");
        Console.WriteLine("LeakOne 结束");
    }

    static void Main()
    {
        ResourceHolder holder = new ResourceHolder("holder.txt");
        holder.Write(new byte[] { 65, 66, 67 });
        holder.Dispose();
        holder.Dispose();

        try { holder.Write(new byte[] { 68 }); }
        catch (ObjectDisposedException ex) { Console.WriteLine("释放后再用: " + ex.Message); }

        LeakOne();
        GC.Collect();
        GC.WaitForPendingFinalizers();
        Console.WriteLine("主线程结束");
    }
}
```

```text
构造: 文件已打开
Dispose(true): 托管资源已释放
释放后再用: Cannot access a disposed object.
Object name: 'ResourceHolder'.
构造: 文件已打开
LeakOne 结束
Dispose(false): 终结器线程，不能碰托管对象
主线程结束
```

整套样板只需要弄懂一件事：**为什么需要 `bool disposing` 这个参数？**

清理有两条入口。代码显式调用 `Dispose()` 时传入 `true`，所有托管字段都还活着，可以安全地调 `_stream.Dispose()`。GC 回收时在终结器线程上调用 `~ResourceHolder()` 传入 `false`，此时 `_stream` 这类托管对象可能已被终结。这时候再碰它们会抛 `ObjectDisposedException` 或引发崩溃，只能释放自己直接持有的裸非托管句柄。

释放后再调用 `Write`，`_disposed` 检查会立刻抛 `ObjectDisposedException: Cannot access a disposed object.`。显式释放完加上 `GC.SuppressFinalize(this)`，通知 GC 不必再跑终结器，省得对象被送进终结队列多活一轮。

上例为了演示两条路径，把 `FileStream` 放在了 `disposing == true` 分支，所以 `Dispose(false)` 实际没有释放句柄。真实的 `FileStream` 内部靠 `SafeFileHandle`（继承标准库专门包装系统句柄的 `SafeHandle`）自己的终结器兜底。如果只是包装别人的 `IDisposable`，不要写终结器，直接持有裸非托管句柄才需要这一整套。

## 所有权

`IDisposable` 只规定「怎么释放」，没规定「谁释放」。这件事靠两条约定：

1. **谁创建，谁释放。** `new FileStream` 的那段代码负责 `Dispose`，要么用 `using` 包住，要么通过返回值明确交出所有权。忘了释放，GC 终结器回收前句柄一直占着，Windows 上再次打开就会报 `IOException`（文件正被另一个进程使用）。
2. **不要释放别人给你的对象。** 方法接收 `Stream` 参数时，不知道调用方后面还要不要继续写。擅自把它关掉，调用方下一行就会抛 `ObjectDisposedException: Cannot access a closed file.`。

第二条经常被违反。`SaveReport(Stream output)` 顺手调了 `output.Dispose()`，调用方接着往同一个流里写就会直接抛 `ObjectDisposedException`。正确做法要么在文档里写明接管所有权，要么提供 `leaveOpen` 参数，标准库里的 `StreamWriter` 就是这样设计的。

所有权能转移，但必须显式。`using` 块里的对象归块所有，出块即释放。方法把 `IDisposable` 返回给调用方，所有权随之转移，调用方必须用 `using` 接住。

## 坑

::: pitfall 忘了 Dispose，文件被锁
在 Windows 上打开一个文件不关，第二个进程（或者同一个程序的另一次运行）会拿到这条消息：

```text
The process cannot access the file 'E:\work\locked.txt' because it is being used by another process.
```

中文系统上是「另一个程序正在使用此文件，进程无法访问。」这条消息不告诉你**是谁**占着，只能靠猜、靠 Process Explorer 或重启。服务端更隐蔽：连接池占满时会报「超时时间已到，但是尚未从池中获取连接」。它看起来像网络问题，根因往往是某个 `catch` 分支里 `connection` 没关。

`using` 最大的价值是让遗漏在代码审查时一眼看出来：看到一个 `new FileStream` 却没被 `using` 包住，就立刻该问一句「谁负责关」。
:::

## 收束

::: recap
GC 管托管内存，管不了文件句柄。`IDisposable.Dispose()` 把「持有外部资源、用完必须显式归还」写成了接口约定，且必须幂等。`using` 是 `try/finally` 加判空的语法包装，释放点确定、顺序后进先出。`Dispose(bool)` 模式只在直接持有裸非托管句柄时才需要终结器，包装别人的 `IDisposable` 不需要。

所有权只有两条规矩：谁创建谁释放，不释放别人给的。编译器不知道你该在哪一行关文件，但它能保证出了 `using` 块一定调用 `Dispose`。下一章开始，我们把这些手写形式一颗一颗换回语法糖。
:::

## 练习

1. 把 `WriteThenFail` 里的 `try/finally` 改成 `using (...)`，确认输出完全一致。然后把 `throw` 移到 `using` 块外，观察文件还会不会被关。
2. 给 `TempFile` 加一个 `Write(string text)` 方法，内部用 `File.AppendAllText`。在 `Dispose` 之后调用它，让它抛 `ObjectDisposedException`。
3. 写一个 `Connection` 类，构造时打印「已连接」，`Dispose` 时打印「已断开」。用嵌套 `using` 创建两个，观察断开顺序，再把内层改成在 `using` 块里抛异常，确认两个都断开了。
