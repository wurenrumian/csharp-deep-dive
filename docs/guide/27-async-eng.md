---
title: 27. 异步工程与并发
---

# 27. 异步工程与并发

第 22 章拆开了 [`async/await` 这台状态机](/guide/22-async)：`await` 把方法切成几段，续体挂在任务上，线程该回哪回哪。

语法过关了，真实系统里还得解决四件事：怎么停下来、最多能同时干几件、出错了怎么收、生产比消费快怎么办。这四件全在管资源预算。

## 问题

一个报表接口要拉三个下游：订单、库存、汇率。写成并行：

```csharp
Task<Order[]> orders = orderClient.GetAllAsync();
Task<Stock[]> stock = stockClient.GetAllAsync();
Task<decimal> rate = rateClient.GetAsync("CNY");

await Task.WhenAll(orders, stock, rate);
```

四个漏洞，每个都会在生产环境咬人：

- 上游超时取消了请求，你这边三个 HTTP 调用还在跑，占着连接。
- 下游一慢，积压的请求把连接池打满，整个服务拖死。
- 三个调用里两个失败，`catch` 只看到一个，你修完一个再上线，发现第二个。
- 一晚上推了十万条消息，消费端每秒钟只吃得下两千条，内存一路涨到 OOM。

## 取消：一个令牌传到底

`CancellationToken` 是一个只读的「已取消」标志加一个回调列表。它由 `CancellationTokenSource` 生产：

```csharp
using System.Diagnostics;

using CancellationTokenSource cts = new();
cts.CancelAfter(TimeSpan.FromMilliseconds(500));   // 500ms 后自动取消
Stopwatch sw = Stopwatch.StartNew();
int ticks = 0;

using CancellationTokenRegistration reg = cts.Token.Register(
    () => Console.WriteLine("回调: 令牌已取消"));

try
{
    while (true)
    {
        cts.Token.ThrowIfCancellationRequested();      // 主动检查
        await Task.Delay(100, cts.Token);              // 让等待也响应取消
        ticks++;
    }
}
catch (OperationCanceledException)
{
    Console.WriteLine($"第 {ticks} 次循环后停下，耗时 {sw.ElapsedMilliseconds} ms");
}
```

```text
回调: 令牌已取消
第 4 次循环后停下，耗时 515 ms
```

三个 API，三种职责：

- `ThrowIfCancellationRequested()` 是**主动检查**。没取消就什么都不做，取消了抛 `OperationCanceledException`。
- `Task.Delay(100, token)` 把令牌交给底层，**等待期间**一取消就立刻返回，不用等满 100 毫秒。
- `Register` 挂回调，清理资源、打日志、通知别处。回调跑在触发取消的那个线程上，别在里面干重活。

`CancellationTokenSource` 通常由入口创建：ASP.NET Core 每个请求给你一个，控制台程序自己建一个挂在 `Ctrl+C` 上。然后它作为参数一路往下传：

```csharp
public async Task<Report> BuildAsync(DateOnly day, CancellationToken token)
{
    Order[] orders = await _orders.GetAllAsync(day, token);
    decimal rate = await _rate.GetAsync("CNY", token);
    return Compose(orders, rate);
}
```

### 取消是协作式的

取消不会强杀线程，只是打个招呼。令牌就是一个标志位，没有任何机制强迫你的代码去看它。

```csharp
// 这段代码无法被取消
public async Task<int> CountAsync(CancellationToken token)
{
    int total = 0;
    for (int i = 0; i < 100_000; i++)
    {
        total += await ExpensiveStepAsync(i);   // 没传 token，内部也不检查
    }

    return total;
}
```

调用方 `Cancel()` 了，这个方法照跑十分钟。因为 `ExpensiveStepAsync` 内部既没接收令牌，也没检查令牌。`CancellationToken` 只有一种用法有效：**接收、检查、往下传**。漏掉任何一环，链条就断了。

所以要给公共 API 加取消能力，签名里必须带上 `CancellationToken`。`HttpClient.GetAsync`、`File.ReadAllTextAsync`、`Task.Delay` 全都有，你自己写的库方法也应该有。

## 异常：WhenAll 只给你一个

`await Task.WhenAll(a, b)` 在任一任务失败时抛出异常，但只抛**第一个**：

```csharp
Task a = FailAsync("A", 50);
Task b = FailAsync("B", 10);
Task all = Task.WhenAll(a, b);

try
{
    await all;
}
catch (InvalidOperationException ex)
{
    Console.WriteLine("await 只抛出: " + ex.Message);
}

foreach (Exception ex in all.Exception!.InnerExceptions)
{
    Console.WriteLine("all.Exception 里: " + ex.Message);
}
```

```text
await 只抛出: 任务 B 失败
all.Exception 里: 任务 B 失败
all.Exception 里: 任务 A 失败
```

两个任务都挂了，`catch` 只拿到一个。另一个没丢，它被塞进了 `all.Exception` 这个 `AggregateException`。不把里面全掏出来，就等于漏掉一条故障信息：修完 B 上线，才发现 A 也在挂。

想收齐全部异常，就在 `await` 失败后去遍历 `all.Exception.InnerExceptions`。里面的顺序按任务失败先后排，不是按传入顺序，所以上面先挂的 B 排在前头。

顺带一句：`Task.WhenAll` 会等所有任务结束才完成，即使第一个早就失败了。想让完成的立刻返回，用 `Task.WhenAny` 自己写循环，或者 .NET 9 的 `Task.WhenEach`。

## 超时：WhenAny 加一个计时器

超时的通用形状是「谁先完成用谁」：

```csharp
Task<string> work = SlowCallAsync();
Task finished = await Task.WhenAny(work, Task.Delay(TimeSpan.FromMilliseconds(300)));

if (finished != work)
{
    Console.WriteLine("超时，先返回 504");
}
```

这种写法只是**不再等**，`work` 还在后台跑。真正的超时应该传令牌，让下游停下来：

```csharp
using CancellationTokenSource timeout = new(TimeSpan.FromMilliseconds(300));
try
{
    string result = await SlowCallAsync(timeout.Token);
}
catch (OperationCanceledException) when (timeout.IsCancellationRequested)
{
    // 这次取消是我自己发起的，不是上游要求的
}
```

加上 `when` 过滤，是为了把「上游取消」和「自己超时」分开。两者都抛 `OperationCanceledException`，但前者该直接退出，后者该返回 504。

## 限流：信号量

下游只允许 4 个并发，你有 20 个任务要跑。`SemaphoreSlim` 就是那个计数器：

```csharp
using SemaphoreSlim gate = new(4);          // 同时最多 4 个
object sync = new();
int current = 0;
int peak = 0;

async Task Download(int id)
{
    await gate.WaitAsync();                  // 没位置就在这里排队
    try
    {
        lock (sync)
        {
            current++;
            peak = Math.Max(peak, current);
        }

        await Task.Delay(50);                // 假装在下载
    }
    finally
    {
        lock (sync) { current--; }
        gate.Release();                      // 一定要还，否则配额永久泄漏
    }
}

await Task.WhenAll(Enumerable.Range(0, 20).Select(Download));
Console.WriteLine($"20 个任务，峰值并发 {peak}");
```

```text
20 个任务，峰值并发 4
```

这里必须用 `WaitAsync`，用 `Wait` 会卡死当前线程，白费异步。`Release` 要放进 `finally`，和[第 18 章](/guide/18-dispose)的所有权规则同理，借了配额无论是否抛异常都得还。

`lock` 和 `await` 不能混用：

```text
error CS1996: 无法在 lock 语句体中等待
```

编译器直接拒绝。因为 `lock` 是线程绑定的，`await` 之后你可能已经换了一个线程，`Monitor.Exit` 会在错误的线程上执行。需要异步互斥锁时，用不绑定线程的 `SemaphoreSlim(1)`。

上面那个 `lock` 只包住了自增，没有 `await`，所以合法。日常按这条规矩写就行：锁只包内存操作，`await` 放在锁外面。

## 异步流：边产生边消费

拉一个分页接口，十页。老写法是先收齐：

```csharp
List<Item> all = new();
for (int page = 1; page <= 10; page++)
{
    all.AddRange(await client.GetPageAsync(page));   // 十页全在内存里
}
```

一页十万条、十页就是一百万条对象常驻内存，而消费端可能只是往 CSV 里写。用 `IAsyncEnumerable<T>` 可以让产出和消费交替跑，内存里始终只留当前这一页。

```csharp
static async IAsyncEnumerable<int> PagesAsync()
{
    for (int page = 1; page <= 3; page++)
    {
        await Task.Delay(100);       // 取一页
        yield return page;           // 立刻交出去
    }
}

await foreach (int page in PagesAsync())
{
    Console.WriteLine("处理 " + page);
}
```

```text
处理 1
处理 2
处理 3
```

`yield return` 让方法变成迭代器，`async` 让它能 `await`，两者相加就是异步地产出一个序列。消费端用 `await foreach`，每条处理完才拉下一条，自带背压。

有个语法限制：`yield return` 不能写在带 `catch` 的 `try` 块里，也不能写在 `catch` 或 `finally` 块里（只带 `finally` 的 `try` 块可以）。写异步迭代器遇到这类编译错误时别硬绕，把 `yield return` 挪到 `try/catch` 外面。

## Channel：生产者和消费者之间的一根管子

`IAsyncEnumerable` 是拉模型（消费端要，才生产）。消息队列那种「生产者不知道谁在消费」的场景，要推模型，用 `Channel<T>`：

```csharp
Channel<int> channel = Channel.CreateBounded<int>(10);   // 容量 10
Stopwatch sw = Stopwatch.StartNew();
int consumed = 0;
long producerMs = 0;
int consumedAtEnd = 0;

Task producer = Task.Run(async () =>
{
    for (int i = 0; i < 50; i++)
    {
        await channel.Writer.WriteAsync(i);   // 满 10 个就在这里等
    }

    producerMs = sw.ElapsedMilliseconds;
    consumedAtEnd = Volatile.Read(ref consumed);
    channel.Writer.Complete();                // 告诉消费者：没有更多了
});

await foreach (int item in channel.Reader.ReadAllAsync())
{
    consumed++;
    await Task.Delay(20);                     // 消费者很慢
}

await producer;
Console.WriteLine($"生产者写完 50 个用了 {producerMs} ms，此时消费者只拿到 {consumedAtEnd} 个");
Console.WriteLine($"总耗时 {sw.ElapsedMilliseconds} ms，消费 {consumed} 个");
```

```text
生产者写完 50 个用了 1211 ms，此时消费者只拿到 40 个
总耗时 1554 ms，消费 50 个
```

关键在 `CreateBounded`。换成 `Channel.CreateUnbounded<int>()`，生产者几毫秒就把 50 个全塞进去然后退出，队列在内存里无限膨胀。有界队列则会把「消费不过来」变成「生产变慢」。这就是**背压（backpressure）**：压力顺着管道往上游传，不让堆内存替它兜底。

上面输出里生产者跑了 1.2 秒，写完 50 个时消费者已消化 40 个，生产端始终只领先 10 个。这就是容量 10 在起作用。

## 几件小事

**并发字典。** `Dictionary` 在多线程下会坏（扩容时读到半成品，甚至死循环）。`ConcurrentDictionary` 的复合操作是原子的：

```csharp
ConcurrentDictionary<string, int> hits = new();

// 「读-改-写」三步合成一步，两个线程同时来也不会丢计数
hits.AddOrUpdate("GET /orders", addValue: 1, (key, old) => old + 1);
```

**原子操作。** `Interlocked.Increment(ref counter)` 比 `lock` 轻，专门用于单个数字的加减。`Volatile.Read` / `Volatile.Write` 管的是「这个值别被编译器缓存进寄存器」。

**`async void`。** 只有事件处理器该用。它的异常没有任务承载，会直接冲到线程池，把进程干掉。普通方法一律 `async Task`。

## 坑

::: pitfall Task.Run 不是异步

```csharp
public Task<int> ComputeAsync(int x)
{
    return Task.Run(() => HeavySyncCompute(x));   // 换了个线程跑阻塞代码
}
```

这**只是把阻塞挪到了线程池**。调用方 `await` 时不阻塞自己了，但线程池里少了一个线程，吞吐量一点没提升。CPU 密集的活它帮不上忙（要并行就用 `Parallel.For`）；IO 密集的活它反而有害（本该释放线程去干别的，现在被占着）。

第二个坑是 `.Result` 和 `.Wait()`。在 ASP.NET Core 里，线程池线程被 `.Result` 占死，续体又抢不到空闲线程来跑，最终靠线程池饥饿拖成死锁。症状是 QPS 断崖式下跌，线程数一路涨到几千。修法只有一个：一路 `async` 到顶，别在中间同步等待。

第三个坑是并发数没有上限。`Enumerable.Range(0, 10000).Select(Download)` 会瞬间发起一万个请求，把下游和自己的连接池一起打穿。这就是上一节 `SemaphoreSlim` 存在的理由。
:::

## 收束

异步的目的是**让线程在等待时不占资源**。线程、连接、内存全有配额，这一章的工具各管一笔账。取消用来提前释放占用的连接，信号量卡住并发上限，有界队列逼着上游放慢速度。

判断一段异步代码过不过关，别数它写了多少个 `async`。看三件事就行：令牌有没有一路传下去、并发有没有上限、失败时异常有没有收齐。

::: recap

- `CancellationToken` 只有「接收、检查、往下传」三件事都做到才有效；取消是协作式的，不看令牌的代码停不下来。
- `await Task.WhenAll` 只抛第一个异常，全部异常在 `Task.Exception.InnerExceptions` 里，不在 `catch` 里就丢了。
- 超时用 `Task.WhenAny` 加 `Task.Delay`，或者用带令牌的 `CancellationTokenSource` 让下游真的停下。
- `SemaphoreSlim` 限并发，`Release` 必须放 `finally`；`lock` 里不能 `await`，需要异步互斥就用 `SemaphoreSlim(1)`。
- `IAsyncEnumerable` 是拉模型的边产边消，`Channel` 是推模型的有界队列；`CreateBounded` 才有背压。
:::

## 练习

1. 把取消演示里的 `Task.Delay(100, cts.Token)` 改成 `Task.Delay(100)`，只留 `ThrowIfCancellationRequested`。观察它在取消后还要多久才停，解释差在哪。
2. 给 `Download` 加上令牌参数，在 `Ctrl+C` 时取消全部下载。注意 `WaitAsync(token)` 和 `Task.Delay(50, token)` 都要传。
3. 把 `Channel<int>` 的容量从 10 改成 1，再改成 `CreateUnbounded`，分别跑一次，用生产者的耗时解释两次的差别。
4. 写一个 `IAsyncEnumerable<string>` 读一个 10 万行的文件，用 `await foreach` 统计包含某个关键字的行数。对比 `File.ReadAllLines` 版本的内存占用（`GC.GetTotalMemory`）。
