---
title: 22. async/await 是台状态机
---

# 22. async/await 是台状态机

你在按钮点击事件里写了 `Thread.Sleep(1000)`。界面卡了一秒：拖动窗口没反应，标题栏显示「未响应」，动画停住。

真正的毛病在于**占着线程不放**。这一秒里线程什么都没干，只是睡在那儿死等，偏偏它又是唯一能给界面画下一帧的线程。耗时和阻塞是两码事：网络请求可以耗三秒而不卡界面，`Thread.Sleep(1000)` 却会让整个窗口冻住一整秒。

## 三条路

| 方式 | 谁在等 | 一次能处理几件事 | 代价 |
| --- | --- | --- | --- |
| `Thread` | 一个专用线程 | 一件 | 一个线程约 1MB 栈，创建昂贵 |
| `Task.Run` | 线程池线程 | 线程池那么大 | 线程被占着，池子会被抽干 |
| `async/await` | 没人等 | 一个线程可以挂几千个 | 一个状态机对象 |

前两条路都在挑「用哪个线程去等」。`async/await` 换了个思路，想办法**不占线程地等**。做法是把「等完之后做什么」打包成一个续体（continuation），挂到任务上，然后立刻把当前线程还回去。

## 裸机写法：不要 async，只有回调

`Task` 从 .NET 4 就有，`async/await` 是 .NET 4.5 才来的。没有 `await` 的年代，代码长这样：

::: bare 用 ContinueWith 串起来
```csharp
static void ContinueWithStyle()
{
    DownloadAsync("A", 100).ContinueWith(t =>
    {
        Console.WriteLine("  回调一: " + t.Result);
        DownloadAsync("B", 100).ContinueWith(t2 =>
        {
            Console.WriteLine("  回调二: " + t2.Result);
        });
    });
    Thread.Sleep(400);   // 等回调跑完，真实代码里不该这么写
}
```

每一步都要嵌一层。三步还能看，十步就是「回调地狱」：缩进一路向右，错误处理要在每一层重复，`for` 循环套异步更是写不出来。
:::

## 语法糖：`await` 把回调拍平

::: sugar 同样的逻辑，用 await
```csharp
static async Task<string> DownloadAsync(string url, int ms)
{
    Console.WriteLine("  开始 " + url);
    await Task.Delay(ms);                          // 让出线程，等 100ms
    Console.WriteLine("  完成 " + url);
    return url + " 的内容";
}

static async Task RunAsync()
{
    string a = await DownloadAsync("A", 100);
    string b = await DownloadAsync("B", 100);
    Console.WriteLine("  " + a + " / " + b);
}
```
:::

对照上面的回调版，`await` 省掉了层层缩进的 `ContinueWith(...)`、手动读 `t.Result`，以及末尾硬等的 `Thread.Sleep(400)`。代码看起来像同步写法，从上到下直着读，编译器会替你把它切成几段，分别挂到对应的任务上。

## 完整跑一遍

```csharp title="Program.cs"
using System;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;

class Program
{
    static int Bucket(long ms)
    {
        return (int)((ms + 50) / 100) * 100;
    }

    static async Task<string> DownloadAsync(string url, int ms)
    {
        Console.WriteLine("  开始 " + url);
        await Task.Delay(ms);
        Console.WriteLine("  完成 " + url);
        return url + " 的内容";
    }

    static async Task<int> SerialAsync()
    {
        Stopwatch sw = Stopwatch.StartNew();
        await DownloadAsync("A", 300);
        await DownloadAsync("B", 300);
        await DownloadAsync("C", 300);
        return Bucket(sw.ElapsedMilliseconds);
    }

    static async Task<int> ParallelAsync()
    {
        Stopwatch sw = Stopwatch.StartNew();
        Task<string> a = DownloadAsync("A", 300);
        Task<string> b = DownloadAsync("B", 200);
        Task<string> c = DownloadAsync("C", 100);
        await Task.WhenAll(a, b, c);
        return Bucket(sw.ElapsedMilliseconds);
    }

    static void ContinueWithStyle()
    {
        DownloadAsync("A", 100).ContinueWith(t =>
        {
            Console.WriteLine("  回调一: " + t.Result);
            DownloadAsync("B", 100).ContinueWith(t2 =>
            {
                Console.WriteLine("  回调二: " + t2.Result);
            });
        });
        Thread.Sleep(400);
    }

    static async Task WorkAsync(CancellationToken token)
    {
        for (int i = 0; i < 10; i++)
        {
            token.ThrowIfCancellationRequested();
            await Task.Delay(100, token);
        }
    }

    static async Task FailsAsync()
    {
        await Task.Delay(50);
        throw new InvalidOperationException("内部失败");
    }

    static async Task Main()
    {
        Console.WriteLine("=== 串行 await ===");
        int serial = await SerialAsync();
        Console.WriteLine("串行耗时约 " + serial + "ms");

        Console.WriteLine("=== WhenAll 并行 ===");
        int parallel = await ParallelAsync();
        Console.WriteLine("并行耗时约 " + parallel + "ms");

        Console.WriteLine("=== WhenAny ===");
        Task<string> a = DownloadAsync("A", 300);
        Task<string> b = DownloadAsync("B", 200);
        Task<string> c = DownloadAsync("C", 100);
        Task<string> first = await Task.WhenAny(a, b, c);
        Console.WriteLine("  最先回来的是: " + first.Result);
        await Task.WhenAll(a, b, c);

        Console.WriteLine("=== ContinueWith 版本 ===");
        ContinueWithStyle();

        Console.WriteLine("=== 取消 ===");
        using (CancellationTokenSource cts = new CancellationTokenSource(250))
        {
            try
            {
                await WorkAsync(cts.Token);
            }
            catch (OperationCanceledException)
            {
                Console.WriteLine("  已取消");
            }
        }

        Console.WriteLine("=== 忘记 await ===");
        Task hidden = FailsAsync();
        await Task.Delay(150);
        Console.WriteLine("  忘记 await 的任务状态: " + hidden.Status);
    }
}
```

```text
=== 串行 await ===
  开始 A
  完成 A
  开始 B
  完成 B
  开始 C
  完成 C
串行耗时约 900ms
=== WhenAll 并行 ===
  开始 A
  开始 B
  开始 C
  完成 C
  完成 B
  完成 A
并行耗时约 300ms
=== WhenAny ===
  开始 A
  开始 B
  开始 C
  完成 C
  最先回来的是: C 的内容
  完成 B
  完成 A
=== ContinueWith 版本 ===
  开始 A
  完成 A
  回调一: A 的内容
  开始 B
  完成 B
  回调二: B 的内容
=== 取消 ===
  已取消
=== 忘记 await ===
  忘记 await 的任务状态: Faulted
```

最扎眼的对比在耗时上：串行版本花了 900ms，`WhenAll` 版本只要 300ms。三个请求同时在路上，总耗时等于最慢的那一个，而不是三个相加。这就是不占线程的直接收益——三个 `Task.Delay` 在等待期间都不占线程，而是同时计时。

## 逐行拆解 `await`

```csharp
static async Task<int> FooAsync()
{
    int x = await BarAsync();   // 断点
    return x + 1;
}
```

调用 `FooAsync()` 时，发生三件事：

**`await` 之前，同步执行。** `BarAsync()` 被调用，返回一个 `Task<int>`。`await` 先检查它是否已经完成。要是已经完成（比如命中缓存），就直接拿结果往下走，全程没有线程切换，这也是后面 `ValueTask` 要优化的热路径。

**未完成，就先返回。** `await` 把剩下的代码打包成续体，挂到这个任务上，然后 `FooAsync` 立刻把一个 `Task<int>` 返回给调用方。调用方拿到的是「未来会有结果」的凭据，不是最终数值。

**完成后，从断点继续。** 任务完成时，续体会被调度执行。回到哪个线程看同步上下文（`SynchronizationContext`，把回调送回指定线程的调度器）。控制台没有同步上下文，续体在线程池上跑；WPF 和 WinForms 有，续体会投递（`Post`）回 UI 线程。写 `ConfigureAwait(false)` 就是告诉运行时不用回原上下文，找个线程池线程继续就行。

## 深挖一层：状态机

编译器替你生成了一个状态机结构体，把方法按 `await` 切成几段。它用 `_state` 记住上次停在哪，把跨 `await` 的局部变量搬成字段，再由 `MoveNext` 分段推进。近似还原：

::: deep 方法被切成几段，每段一个 state
```csharp
// 近似还原（字段名简化过）
private struct FooStateMachine : IAsyncStateMachine
{
    public int _state;                                  // 上次停在哪
    public AsyncTaskMethodBuilder<int> _builder;        // 负责造 Task、设结果
    private TaskAwaiter<int> _awaiter;                  // 等的是谁

    public void MoveNext()
    {
        int result;
        try
        {
            TaskAwaiter<int> awaiter;
            if (this._state != 0)
            {
                // 第一段：await 之前的代码
                awaiter = BarAsync().GetAwaiter();
                if (!awaiter.IsCompleted)
                {
                    this._state = 0;
                    this._awaiter = awaiter;
                    this._builder.AwaitUnsafeOnCompleted(ref awaiter, ref this);
                    return;                              // 关键：方法在这里返回
                }
            }
            else
            {
                // 第二段：任务完成后从这里进来
                awaiter = this._awaiter;
                this._awaiter = default(TaskAwaiter<int>);
                this._state = -1;
            }

            result = awaiter.GetResult() + 1;
        }
        catch (Exception ex)
        {
            this._builder.SetException(ex);              // 异常也交给 builder
            return;
        }

        this._state = -2;
        this._builder.SetResult(result);
    }

    public void SetStateMachine(IAsyncStateMachine stateMachine)
    {
        this._builder.SetStateMachine(stateMachine);
    }
}
```

对照第 14 章的迭代器状态机，套路几乎一样：`_state` 记「上次停在哪」，`MoveNext` 用 `if` 跳到对应分支继续跑。真实生成的代码里，跨 `await` 还要用的局部变量也会提升成结构体字段，上面为了短，把结果合成了一行。差别只在谁来推动它：迭代器由 `foreach` 调 `MoveNext` 推进，异步状态机由任务完成时的回调推进。

`await` 对应的那句 `return` 才是关键。方法真的返回了，线程已经还给了系统。等任务完成后，`_builder` 再次调用 `MoveNext`，从 `_state == 0` 的分支切回来，接着跑剩下的代码。**每个 `await` 都相当于一次「切出去、再切回来」。**
:::

## `Task` 与 `ValueTask`，`ConfigureAwait`

`Task` 是引用类型。异步方法一旦真的挂起等待，状态机结构体就要装箱搬到堆上，同时还要分配一个 `Task` 对象。`ValueTask` 是 `struct`，专为**高频且经常同步完成**的热路径设计，比如缓存命中或缓冲区已有数据。它不能 `await` 两次，也不能并发 `await`，普通业务代码别为了省一次堆分配去背这些限制。

`ConfigureAwait(false)` 的意思很直白，**别切回原来的同步上下文**。通用类库应该加它，既避免排队挤 UI 或旧 ASP.NET 线程，也防止死锁。应用层代码（按钮事件、Controller 动作）通常不用加，因为后面本来就要回到原线程去更新界面。

## 并发组合与取消

`Task.WhenAll` 等所有任务结束，任何一个失败都会让组合任务失败，`await` 时抛第一个异常。`Task.WhenAny` 只等最先完成的那一个，其余任务还在后台跑，你要么继续等，要么主动取消。

取消靠传 `CancellationToken`，不靠强杀线程的 `Thread.Abort`。这套机制是协作式的，被调用方在安全点调 `ThrowIfCancellationRequested()`，主动抛 `OperationCanceledException`。上面例子用 `CancellationTokenSource(250)` 定时取消，输出 `已取消`。只要接口支持，就把令牌一路往下传，[第 27 章](/guide/27-async-eng)会展开工程写法。

## 四个坑

::: pitfall `async void` 无法被 await
```csharp
public async void SaveAsync()
{
    await Task.Delay(100);
    throw new InvalidOperationException("失败了");
}
```

`async void` 不返回 `Task`，调用方既没法等，也抓不到异常。异常会直接扔到当前 `SynchronizationContext`：UI 程序弹未处理异常，控制台程序直接崩溃退出。它唯一的合法用途是事件处理器（比如 `button.Click += async (s, e) => { ... };`），因为委托签名定死了 `void`。这种场景下，方法体里必须自己 `try/catch` 到底。
:::

::: pitfall `.Result` 与 `.Wait()` 在同步上下文里死锁
```csharp
// UI 线程
string html = DownloadAsync().Result;

async Task<string> DownloadAsync()
{
    await Task.Delay(1000);   // 续体会被 Post 回 UI 线程
    return "done";
}
```

按时间顺序看就明白为什么会卡死。UI 线程调用 `DownloadAsync()`，跑到 `await` 时任务还没完成，续体被投递进 UI 线程的队列，方法返回一个 `Task`。紧接着 UI 线程执行 `.Result`，**阻塞**自己死等这个任务完成；偏偏续体正排在 UI 线程的队列里等它空出来。线程不空，续体不跑，任务永远完不成。

解法只有两条：一路 `async` 到底改用 `await`，或者把调用挪到线程池线程上（`Task.Run(...).Result` 不会死锁，但依然在阻塞线程）。
:::

::: pitfall `await` 不会自动并行
```csharp
await DownloadAsync("A", 300);   // 300ms
await DownloadAsync("B", 300);   // 再 300ms
```

两个 `await` 是串行的，第二个必须等第一个结束才启动。想并行，先把任务都启动，再一起等：

```csharp
Task<string> a = DownloadAsync("A", 300);
Task<string> b = DownloadAsync("B", 300);
await Task.WhenAll(a, b);
```

`await` 的意思是「等这一个」，不是「同时等」。这个误解在真实项目里特别常见，症状就是明明写了一堆异步，接口还是很慢。
:::

::: pitfall 忘记 `await`，异常被吞
```csharp
Task hidden = FailsAsync();   // 少了一个 await
```

编译照样通过，方法照样跑，`hidden` 成了一个没人管的孤儿任务。里面抛出的异常被默默收进任务的 `Exception` 属性里，没人读，也没人重新抛。进程不崩，日志空白，数据却已经错了。

上面程序输出的 `状态: Faulted` 就是证据，任务早就失败了，只有主动去查状态的人才知道。在 `async` 方法里直接写 `FailsAsync();` 且不接返回值时，编译器会给 `CS4014` 警告；可只要像上面那样赋给一个变量，连警告都会消失。看到 `CS4014` 千万别忽略。
:::

## 收束

`async/await` 不创建线程。它把等待从「占着一个线程干耗」改成了「注册一个续体」：遇到 `await` 先返回，任务完成后再切回来继续跑。代价是一个状态机对象和几次调度，换来的是线程腾出手去干别的活。

::: recap

- 阻塞和耗时是两件事；`await` 解决阻塞，不解决耗时。
- `await` 之前的代码同步执行；未完成就返回 `Task`；完成后从续体恢复。
- 编译器把方法切成状态机：`_state` 记位置，局部变量提升为字段，`builder` 负责造任务和设结果。
- `await` 不并行；要并行就先启动多个任务，再 `WhenAll` / `WhenAny`。
- `async void` 只给事件处理器；`.Result` 在同步上下文里会死锁；忘记 `await` 会吞异常。
:::

## 练习

1. 把 `SerialAsync` 改成「先启动三个任务，再按 A、B、C 的顺序 `await`」。总耗时是多少？和 `WhenAll` 版本比，行为差在哪。
2. 给 `WorkAsync` 的调用方加一条 `cts.CancelAfter(150)`，把 `catch` 里的输出改成打印已完成的循环次数。
3. 写一个 `async Task` 方法，内部 `try/finally`，在 `finally` 里打印一行。分别用正常完成和取消触发，确认 `finally` 都会跑。
