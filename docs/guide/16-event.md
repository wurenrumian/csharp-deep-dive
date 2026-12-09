---
title: 16. 事件与观察者
---

# 16. 事件与观察者

上一章的 `Sorter` 里，你把比较方法传给排序算法。这一章方向反过来：你写一个类，让别人往里注册回调，到了合适时机再由你触发。

看起来只要把委托存进一个公开字段就行。但公开字段谁都能改，任何人一行就能把它赋成 `null`。

## 问题

假设你写了一个下载器，想让调用方知道进度：

```csharp
using System;

public class Downloader
{
    // 注意：这里没有 event
    public Action<int> Progress;

    public void Download()
    {
        for (int i = 1; i <= 4; i++)
        {
            int percent = i * 25;
            if (Progress != null)
            {
                Progress(percent);
            }
        }
    }
}

public class Program
{
    static void OnProgress(int percent)
    {
        Console.WriteLine("界面进度条: " + percent + "%");
    }

    static void Main()
    {
        Downloader downloader = new Downloader();
        downloader.Progress = new Action<int>(Program.OnProgress);
        downloader.Download();

        Console.WriteLine("--- 有人把 Progress 赋成 null ---");
        downloader.Progress = null;
        downloader.Download();

        Console.WriteLine("--- 外部直接把委托当方法调 ---");
        downloader.Progress = new Action<int>(Program.OnProgress);
        downloader.Progress(1000);
    }
}
```

```text
界面进度条: 25%
界面进度条: 50%
界面进度条: 75%
界面进度条: 100%
--- 有人把 Progress 赋成 null ---
--- 外部直接把委托当方法调 ---
界面进度条: 1000%
```

三件事同时坏了：

1. `downloader.Progress = null;` 一行就把所有订阅者全抹掉了。只要有一个调用方不小心把 `+=` 写成 `=`，别人注册的回调全部消失，还不报任何错。
2. 外部可以 `downloader.Progress(1000)`，伪造一个进度。进度条跳到 1000%，而下载器一无所知。
3. 外部可以读到这个字段，把里面的订阅者名单拿走，或者替别人退订。

公开字段谁都能读、谁都能写，但这里你需要的是「谁都能加、谁都能减、只有类自己能调用」。单靠 `public` 和 `private` 凑不出这种访问级别。

## 裸机写法

`event` 关键字加的就是这个访问级别。先把它展开成手写形式，看清楚它到底是什么：

```csharp
using System;

public class Downloader
{
    private Action<int> _progress;

    public event Action<int> Progress
    {
        add { _progress += value; }
        remove { _progress -= value; }
    }

    private Action _completed;

    public event Action Completed
    {
        add { _completed += value; }
        remove { _completed -= value; }
    }

    public void Download()
    {
        for (int i = 1; i <= 4; i++)
        {
            int percent = i * 25;

            // 先拷贝到局部变量，再判空、再调用
            Action<int> handler = _progress;
            if (handler != null)
            {
                handler(percent);
            }
        }

        Action done = _completed;
        if (done != null)
        {
            done();
        }
    }
}

public class ProgressBar
{
    public void Show(int percent)
    {
        Console.WriteLine("进度条: " + percent + "%");
    }
}

public class Program
{
    static void Log(int percent)
    {
        Console.WriteLine("日志: 已下载 " + percent + "%");
    }

    static void OnCompleted()
    {
        Console.WriteLine("日志: 下载完成");
    }

    static void Main()
    {
        Downloader downloader = new Downloader();
        ProgressBar bar = new ProgressBar();

        downloader.Progress += new Action<int>(Program.Log);
        downloader.Progress += new Action<int>(bar.Show);
        downloader.Completed += new Action(Program.OnCompleted);

        downloader.Download();

        Console.WriteLine("--- 退订进度条，再跑一次 ---");
        downloader.Progress -= new Action<int>(bar.Show);
        downloader.Download();
    }
}
```

```text
日志: 已下载 25%
进度条: 25%
日志: 已下载 50%
进度条: 50%
日志: 已下载 75%
进度条: 75%
日志: 已下载 100%
进度条: 100%
日志: 下载完成
--- 退订进度条，再跑一次 ---
日志: 已下载 25%
日志: 已下载 50%
日志: 已下载 75%
日志: 已下载 100%
日志: 下载完成
```

`event` 后面跟的仍然是委托类型，但它声明出来的是**一对访问器**。`add` 和 `remove` 是关键字，编译器像对待属性的 `get` / `set` 一样对待它们，隐式参数 `value` 就是外部传进来的委托。

外面写 `downloader.Progress += handler`，编译器翻译成 `downloader.Progress.add(handler)`；写 `-=` 则翻译成 `remove`。外部对事件只能做这两件事，其他全被编译器拦住：

- `downloader.Progress = null;` 编译失败。事件没有 `set` 访问器。
- `downloader.Progress(1);` 编译失败。事件只能在声明它的类内部调用，外部看不到 `Invoke`。
- `handler = downloader.Progress;` 也编译失败。事件没有 `get`，外面读不到当前订阅者列表。

私有字段 `_progress` 外部连名字都看不见。注册权交给外部，调用权留在类里。

## 编译器替你做了什么

`event` 最常见的写法根本不写访问器：

```csharp
public event Action<int> Progress;
```

这叫字段式事件（field-like event）。编译器替你生成的东西，和你上面手写的几乎一样：

```csharp
// 近似还原，不是真实 IL。编译器生成的字段与事件同名，源码里没法这么写，这里用 _progress 代替
private Action<int> _progress;

public event Action<int> Progress
{
    add { _progress = (Action<int>)Delegate.Combine(_progress, value); }
    remove { _progress = (Action<int>)Delegate.Remove(_progress, value); }
}
```

默认的 `add` / `remove` 就是 `Delegate.Combine` 和 `Delegate.Remove`，和上一章的多播 `+=` / `-=` 是一回事。区别只在可见性：字段私有，访问器公开。

你也可以在访问器里加自己的逻辑。比如第一次订阅时启动资源、最后一个退订时停掉，或者把订阅者放进列表里管理。

::: deep 为什么要先拷贝到局部变量
`if (_progress != null) { _progress(percent); }` 这个写法在单线程下没问题，在多线程下有一个窗口：

```text
线程 A（触发方）                     线程 B（订阅方）
读取 _progress → 非 null
                                    _progress -= 最后一个订阅者
                                    → _progress 变成 null
调用 _progress(...) → NullReferenceException
```

`Action<int> handler = _progress;` 先把当前委托引用抓进局部变量。之后无论 `_progress` 被谁改成 `null`，`handler` 都指向原来那个完整的、不可变的调用列表，调用它不会炸。

至于并发订阅，手写版和字段式不一样。手写 `add` / `remove` 里的 `+=` 要做读、改、写三步，默认不线程安全，并发订阅可能丢掉一个，得自己加锁。不写访问器的字段式事件（`public event Action<int> X;`）从 C# 4 起由编译器生成原子操作（`Interlocked.CompareExchange`），并发 `+=` 不会丢。先拷贝到局部变量负责的是另一件事：保证触发时不撞上 `null`。
:::

## 在真实项目里

`Downloader` 不知道 `Program` 和 `ProgressBar` 的存在。它只声明了一件事：「我会在进度变化时，按这个签名调用注册过的方法」。至于有多少订阅者、它们是谁、拿到进度后干什么，发布方一无所知。

这就是观察者模式（observer pattern）。发布方可以在不知道订阅方类型的前提下编译、测试和复用。比如给 `Downloader` 写单元测试时，直接订阅一个计数器就行，完全不碰界面代码。

这也是控制反转（inversion of control）的雏形。以前是下载器主动去调界面刷新，现在变成界面把方法交给下载器，由下载器在合适的时候反过来调用。第 26 章的[依赖注入](/guide/26-di)是同一思想的另一个方向。那里反转「谁创建谁」，这里反转「谁调用谁」，两者经常一起出现。

## 坑

::: pitfall 忘记退订，订阅方永远回收不了
上一章说过，委托持有 `Target` 的强引用。事件把这条引用藏在了发布方的私有字段里，从外面看不见。

看一个常见场景：

```text
静态的 AppSettings（活到进程结束）
    └── event Changed
            └── 订阅者：SettingsWindow（用户关掉的窗口）

SettingsWindow 关掉了，你把它从界面上移除，变量置 null。
但 AppSettings 的委托链里还躺着 new EventHandler(window.OnChanged)，
这个委托的 Target 就是那个窗口对象。
```

GC 从根（静态字段 → `AppSettings` → 事件委托 → `Target`）一路可达，判定这个窗口还活着。它不会被回收，它订阅的定时器、持有的图片、绑定的数据也全都跟着留着。用户开关窗口二十次，就有二十个已经关掉的窗口躺在内存里，还在继续响应 `Changed` 事件。

窗体应用里这叫「事件泄漏」，服务端叫「订阅者泄漏」。症状通常是内存缓慢上涨、旧对象还在处理新消息、日志里冒出已经「关闭」的对象的输出。

规矩只有一条：**谁订阅，谁负责在生命周期结束时退订**。窗口的 `Dispose` 或 `FormClosed` 里必须写 `settings.Changed -= OnSettingsChanged;`。做不到就换成弱事件（weak event）模式，那是框架库该操心的事。
:::

::: pitfall 在事件处理器里退订自己
有人习惯在回调里处理完就把自己摘掉：

```csharp
void OnCompleted()
{
    Console.WriteLine("完成");
    downloader.Completed -= new Action(OnCompleted);   // 局部变量 downloader 从哪来？
}
```

两个问题。第一，处理器通常拿不到发布方的引用，得额外存一个字段。第二，就算拿到了，在多播委托执行过程中修改它，改的只是字段指向的新委托。当前这一轮遍历用的仍是旧列表，别靠这种实现细节。

需要「只执行一次」的语义，就在处理器里加一个 `bool` 标志挡住，或者让发布方提供 `Once` 注册方法。不要在回调里改订阅链。
:::

## 收束

::: recap
事件就是一个**私有委托字段加一对公开访问器**。`add` / `remove` 收下外部的注册和退订，调用只在类内部发生。

它划出的边界是：注册权给外部，调用权留自己。少了这个边界，任何一句 `=` 都能清空别人的订阅，任何一次外部调用都能伪造你的状态。

记住事件泄漏的画面：窗口已经关了，但下载器或全局配置还攥着它的回调。委托的 `Target` 指着那个窗口，GC 就永远回收不掉它。下一章换个方向，看看方法做不到承诺的事时，该怎么把「出错」传给调用方。
:::

## 练习

1. 把 `Downloader.Progress` 改成字段式事件，删掉手写的 `add` / `remove`，确认程序行为完全不变。
2. 给 `Downloader` 加一个 `event Action<string> Failed`，在 `Download` 里模拟第 3 步失败并触发它。要求 `Main` 里只订阅 `Failed`，不订阅 `Progress`，程序仍然能正常结束。
3. 在 `ProgressBar.Show` 里故意抛一个异常，观察 `Download` 的行为：后面的订阅者还会不会被调用？把 `Download` 改成遍历 `GetInvocationList()`、每个调用包 `try/catch`，再跑一次。
