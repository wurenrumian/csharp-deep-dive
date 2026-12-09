---
title: 7. 手写属性，理解封装
---

# 7. 手写属性，理解封装

第 6 章的 `BankAccount` 能存钱、能取钱、能打印，但你连余额是多少都查不到。所有字段都是 `private`，外面只能隔着方法看。

第一个真实需求立刻就来了，现在要查余额。

## 问题

最直接的办法是加一个读方法：

```csharp
public decimal GetBalance()
{
    return this._balance;
}
```

读解决了，写也对称地补一个方法：

```csharp
public void SetBalance(decimal value)
{
    if (value < 0m)
    {
        throw new ArgumentOutOfRangeException("value");
    }

    this._balance = value;
}
```

这句校验和 `Deposit` 里的规则完全一样，现在有了第二份拷贝。调用方写起来也别扭：

```csharp
account.SetBalance(account.GetBalance() + 100m);
```

一行里两次方法名、两层括号，干的只是「加一百块」。而且 `Deposit`、`Withdraw`、`SetBalance` 现在成了三条写入路径，规则一变，三处都得跟着改。

你需要的是读随便读，写必须过安检，而且安检只有一道。字段做不到这一点，它要么全开放，要么全封闭。

C# 给出的解法是**属性**（property）。属性在运行时就是两个方法，一个读一个写，编译器把它们伪装成字段的样子。

## 裸机写法

```csharp title="Program.cs"
using System;

class BankAccount
{
    private decimal _balance;
    private readonly string _owner;

    public BankAccount(string owner, decimal openingBalance)
    {
        this._owner = owner;
        this.Balance = openingBalance;   // 走 setter，校验只有一份
    }

    public decimal Balance
    {
        get
        {
            return this._balance;
        }
        private set
        {
            if (value < 0m)
            {
                throw new ArgumentOutOfRangeException("value");
            }

            this._balance = value;
        }
    }

    public string Owner
    {
        get
        {
            return this._owner;
        }
    }

    public void Deposit(decimal amount)
    {
        if (amount <= 0m)
        {
            throw new ArgumentOutOfRangeException("amount");
        }

        this.Balance = this.Balance + amount;
    }

    public bool Withdraw(decimal amount)
    {
        if (amount <= 0m)
        {
            return false;
        }

        if (amount > this.Balance)
        {
            return false;
        }

        this.Balance = this.Balance - amount;
        return true;
    }
}

class Program
{
    static void Main()
    {
        BankAccount alice = new BankAccount("alice", 100m);
        alice.Deposit(50m);
        alice.Withdraw(30m);

        Console.WriteLine("户主 " + alice.Owner);
        Console.WriteLine("余额 " + alice.Balance.ToString("0.00"));
    }
}
```

```text
户主 alice
余额 120.00
```

外部想写余额，会直接被编译器拦下：

```csharp
alice.Balance = 999m;   // 编译错误 CS0272：set 访问器不可访问
```

```text
error CS0272: 属性或索引器“BankAccount.Balance”不能用在此上下文中，
因为 set 访问器不可访问
```

报错里说的「访问器」（accessor），就是属性背后负责读或写的那个方法，习惯叫 getter 和 setter。效果很直接，读用字段语法，写受方法权限管着。

## 逐行拆解

### value 是隐式参数

`set` 里面的 `value` 是编译器自动塞进来的参数，不用你声明，装着你赋进去的那个值。

所以你写 `alice.Balance = 999m` 的时候，`value` 等于 `999m`。写 `this.Balance = this.Balance + amount` 的时候，`value` 等于「旧余额加 amount」的结果。

因为它是参数，所以你不能在 `set` 里改它的类型，也不能在 `set` 外面用它。

### get 和 set 就是两个方法

属性在运行时就是两个方法（一个读一个写），外加一条写进编译产物里的说明记录，叫**元数据**（metadata）。近似还原一下：

```csharp
// 近似还原：编译器为 Balance 生成的成员
public decimal get_Balance()
{
    return this._balance;
}

private void set_Balance(decimal value)
{
    if (value < 0m)
    {
        throw new ArgumentOutOfRangeException("value");
    }

    this._balance = value;
}
```

然后 `alice.Balance` 编译成 `alice.get_Balance()`，`this.Balance = x` 编译成 `this.set_Balance(x)`。IL 里没有「属性调用」这种指令，只有方法调用。

编译出来的程序集里会留一条 `Property` 元数据记录，写明属性的名字、类型，以及读方法和写方法分别对应谁。反射、序列化、调试器、数据绑定都靠这条记录工作。它们看到的是一个叫 `Balance` 的属性，而不是两个毫不相干的普通方法。

### 构造器里也能走属性

`this.Balance = openingBalance;` 在构造器里调用了私有的 setter，这样校验逻辑就只有一处。将来规则改成「余额不能超过一千万」，只改 setter，构造器自动跟上。

如果构造器里直接写 `this._balance = openingBalance;`，你就有了两条写入路径，其中一条没有校验。这是封装类 bug 最常见的来源。

### 只读属性：只有 get

`Owner` 只有 `get`，没有 `set`。它在构造器里被赋给 `_owner`，之后外部读得到、改不了，类内部也改不了。

没有 setter，外部确实改不了；但类内部别的成员照样能写 `_owner`，真正锁死它的是 `readonly`。留着 `readonly` 能让编译器替你兜底，靠的不是口头约定。

`private set` 和「只有 get」是两种不同的意图，别混：

| 写法 | 谁能写 | 适用 |
| --- | --- | --- |
| 只有 `get` | 只有构造器和字段初始化 | 值一旦确定就永不变，比如 ID、户主、创建时间 |
| `private set` | 类自己的任何方法 | 状态由类自己推进，比如余额、状态机 |
| `public set` | 所有人 | 数据传输对象；业务对象上很少是对的 |

只有 `set` 没有 `get` 的「只写属性」也存在，但几乎只用于塞密码这类场景。在业务代码里看到它，先怀疑一下设计。

## 属性不是字段

属性用起来像字段，但它不是存储位置。

最直接的后果是不能当 `ref` 或 `out` 参数传：

```csharp
static void AddTen(ref decimal target)
{
    target = target + 10m;
}

class Program
{
    static void Main()
    {
        BankAccount alice = new BankAccount("alice", 100m);
        AddTen(ref alice.Balance);   // 编译错误
    }
}
```

```text
error CS0206: 非引用返回属性或索引器不能用作 out 或 ref 值
```

`ref` 要求传入一个**稳定的内存地址**，好让被调方法直接往里写。属性背后是方法调用，`get` 吐出一个值，`set` 吃进一个值，中间没有一个「余额所在的地址」可以交出去。

这条限制在真实项目里会咬人。比如你想写 `decimal.TryParse(s, out account.Balance)`，编译不过，只能先 `out` 到一个局部变量，校验通过后再赋给属性。编译器拦得对，直接交出地址就会绕过 setter 校验，属性就白设计了。

## 校验放在哪：抛异常还是返回 bool

同一条不变量（对象必须始终满足的规则，比如余额不能为负），有两种表达方式。

**写法一：setter 抛异常。**

```csharp
private set
{
    if (value < 0m)
    {
        throw new ArgumentOutOfRangeException("value");
    }

    this._balance = value;
}
```

**写法二：给一个 Try 方法。**

```csharp
public bool TrySetBalance(decimal value)
{
    try
    {
        this.Balance = value;
        return true;
    }
    catch (ArgumentOutOfRangeException)
    {
        return false;
    }
}
```

`TrySetBalance` 和 setter 在同一个类里，所以 setter 是 `private` 也照样能调。对外暴露的只有 `TrySetBalance` 这一个入口。

它没有自己再校验一遍，直接调用 setter，把异常翻译成 `false`。不过这段写法只是为了演示代价，生产代码应该先用私有方法校验再赋值，不要在 setter 里靠异常传信号。

如果它自己写一遍 `if (value < 0m) return false;`，你就有了两条校验路径。三个月后有人改了 setter 的规则，忘了改 `TrySetBalance`，两个入口对同一个值给出不同答案。这类 bug 极难查，因为两条路径都「看起来对」。

选择标准：

| 情况 | 选什么 | 为什么 |
| --- | --- | --- |
| 传错值说明调用方有 bug | setter 抛异常 | 让它尽早炸，别把错误数据存进去 |
| 值来自用户输入或外部系统，失败是常态 | Try 方法返回 `false` | 每次失败都要构造异常并展开栈，代价高也难读 |
| 两个入口都需要 | 抽公共校验，setter 抛异常、Try 返回 `false` | 校验只有一份，又避免用异常传信号 |

第 5 章的 `TryDivide` 也是这套逻辑，能预期的失败用返回值，不能预期的错误用异常。

::: pitfall setter 里做重活

```csharp
public decimal Balance
{
    get
    {
        return this._balance;
    }
    set
    {
        this._balance = value;
        this.SaveToDisk();   // 每次赋值都写一次文件
    }
}
```

然后有人写了这个：

```csharp
for (int i = 0; i < 1000; i++)
{
    account.Balance = account.Balance + 1m;
}
```

一千次磁盘写。而且每次都在「读属性 → 加一 → 写属性」，一千次 `get_Balance` 加一千次 `set_Balance`，每次 set 都顺带一次 IO。

setter 里只该做内存操作和 O(1) 的校验。要落盘就给一个显式的 `Save()`，让调用方自己决定什么时候付这个代价。

比 setter 里做 IO 更糟的是 getter 里有副作用。调试器在 Watch 窗口里显示一个属性就会调用 getter，你在调试时多点两下，程序状态就变了。这类 bug 能让人怀疑人生。
:::

::: pitfall struct 的属性返回副本

[第 8 章](/guide/08-struct)会细讲，这里先记一句：

如果 `_inner` 是 `struct`，那么 `get` 返回的是它的**副本**。所以 `obj.Inner.X = 5` 连编译都过不去（CS1612），而 `obj.Inner.Increment()` 编译得过、改的却是那个临时副本。在 `class` 上成立的「属性就是字段」的直觉，在 `struct` 上会整个失效。
:::

## 索引器，先提一句

C# 还允许属性带参数，语法是 `this[int index]`，叫**索引器**（indexer）。它和属性一样是方法加元数据，只是元数据里的名字叫 `Item`，编译器把 `list[0]` 翻译成 `list.get_Item(0)`。第 11 章讲数组和集合时会用到。

## 收束

封装的核心是**让所有写入都经过同一个地方，把不变量卡死在那条路径上**，而不是机械地把字段全改成 `private`。

私有字段配属性，就是为了守住这条唯一的写入路径。只要构造器和业务方法都走属性写入，语言就能替你拦住绕过校验的赋值。

::: recap

- 属性是两个方法（`get`、`set`）加一条元数据，用法像字段，运行时就是方法调用。
- `value` 是 `set` 的隐式参数；`private set` 让外部只读、内部可写。
- 属性不是存储位置，不能当 `ref` / `out` 参数，因为 `ref` 需要一个地址。
- 校验只写一份。需要抛异常和 Try 两个入口时，抽一份公共校验，别靠捕获异常当流程控制。
- setter 里只做内存操作；IO、日志、通知都留给显式方法。
:::

## 练习

1. 给 `Balance` 加一条规则：单次存款不能超过 50000。想想这条规则该放 setter 还是放 `Deposit`，为什么。
2. 把 `Owner` 改成可写属性，但在 setter 里拒绝空字符串和 `null`。写完再改回只读——你的代码里有多少地方依赖「户主不变」？
3. 写一个 `TryWithdraw(decimal amount, out decimal remaining)`，成功时 `remaining` 是取完之后的余额，失败时是当前余额。要求它内部调用 `Withdraw`，不重复写判断。
