---
title: 6. class：状态放在哪里
---

# 6. class：状态放在哪里

第 5 章的方法能收参数、能返回结果，但它们记不住任何东西。方法一返回，栈帧就没了，局部变量跟着消失。银行账户不行，你今天存进去的钱，明天还得在。

问题就来了，**一个值怎么活过一次方法调用？**

## 问题

先试最直觉的写法，把余额放在方法里：

```csharp
static decimal Deposit(decimal balance, decimal amount)
{
    balance = balance + amount;
    return balance;
}
```

这段代码没错，但它把「记住余额」的责任推给了调用方。调用方得自己抱着 `balance` 到处走，一不小心就用了过期的副本。真实项目里，「谁手里是最新的余额」会变成一场灾难。

那就换方向：把余额提出来，变成方法外面的变量。

```csharp
static decimal _balance = 0m;

static void Deposit(decimal amount)
{
    _balance = _balance + amount;
}
```

现在它能记住了，但记错了对象。`static` 字段属于类型，不属于某个账户。开两个账户会共用同一个 `_balance`，张三取走一百块，李四的余额也跟着少一百。

**状态必须和数据归属绑在一起。** 语言需要一个东西，同时装下一堆字段和操作这些字段的方法，并且能按需造出很多份互不干扰的实例。

那个东西就是 `class`。

## 裸机写法

```csharp title="Program.cs"
using System;

class BankAccount
{
    private decimal _balance;
    private readonly string _owner;

    public BankAccount()
        : this("未命名", 0m)
    {
    }

    public BankAccount(string owner, decimal openingBalance)
    {
        this._owner = owner;
        this._balance = openingBalance;
    }

    public void Deposit(decimal amount)
    {
        if (amount <= 0m)
        {
            throw new ArgumentOutOfRangeException("amount");
        }

        this._balance = this._balance + amount;
    }

    public bool Withdraw(decimal amount)
    {
        if (amount <= 0m)
        {
            return false;
        }

        if (amount > this._balance)
        {
            return false;   // 余额不足不是异常，是业务结果
        }

        this._balance = this._balance - amount;
        return true;
    }

    public void Print()
    {
        Console.WriteLine(this._owner + " 余额 " + this._balance.ToString("0.00"));
    }
}

class Program
{
    static void Main()
    {
        BankAccount alice = new BankAccount("alice", 100m);
        BankAccount bob = new BankAccount();

        alice.Deposit(50m);
        bool ok = alice.Withdraw(200m);

        Console.WriteLine("取 200 成功吗：" + ok);
        alice.Print();
        bob.Print();
    }
}
```

```text
取 200 成功吗：False
alice 余额 150.00
未命名 余额 0.00
```

这个类**没有属性**。外部既不能读余额，也不能直接写余额，只能调用 `Deposit`、`Withdraw`、`Print`。第 7 章再把属性补上，现在先确认一件事，一个类只靠字段和方法就能工作。

## 逐行拆解

### 字段：对象的内存形状

`_balance` 和 `_owner` 是**实例字段（instance field）**。它们属于每一个具体对象，两个 `BankAccount` 就有两份独立的 `_balance`。`private` 表示只有这个类自己的代码能碰它们；`readonly` 表示只能在声明处或构造器里赋值，对象构造完成后就不能再改。

这里用 `decimal` 而不用 `double`，因为钱不能有二进制浮点误差。第 2 章埋的伏笔，到这里用上了。

### this 是藏起来的第一个参数

`this._balance` 里的 `this`，指的是「这次调用作用在哪个对象上」。写 `alice.Deposit(50m)` 时，编译器传了两个参数，`alice` 的引用和 `50m`。你可以近似理解为：

```csharp
// 近似还原：实例方法的真实签名
static void Deposit(BankAccount this, decimal amount)
```

实例方法里直接写 `_balance` 和写 `this._balance` 是同一个字段。加上 `this.` 能一眼分清「这是状态，不是局部变量」，参数和字段同名时也能救你一次，本书后面统一加上。

`static` 方法没有 `this`，这就是它在 `Main` 里必须靠参数拿数据的原因。

### 两个构造器，一条构造器链

`BankAccount()` 方法体是空的，只写了 `: this("未命名", 0m)`，把初始化转交给下面那个构造器。

好处是初始化逻辑只有一份。如果哪天 `_balance` 的初始值要改，你只改下面那个构造器，上面这个自动跟上。两个构造器各自抄一遍赋值，是这类 bug 的常见产地。

只要你手写了任何一个构造器，编译器就不再免费送你无参构造器。碰到 `new BankAccount()` 编译不过，多半是你把默认构造器写没了。

### readonly 只能在构造器里赋值

`_owner` 在声明处没给值，只在带参数的那个构造器里写了一次（无参构造器通过 `this(...)` 转交给它）。`readonly` 的规则就是只允许在声明处或构造器里赋值，进了构造器就能写，出了构造器就彻底锁死。

在 `Deposit` 里写 `this._owner = "x"` 会直接编译失败。`readonly` 把不可变交给编译器兜底，不靠自觉。第 7 章的只读属性是同一件事的另一种包装。

## new 到底做了什么

`new BankAccount("alice", 100m)` 会按顺序走完四步。

```text
new BankAccount("alice", 100m)

① 分配                     ② 清零
   堆上按字段总大小            _balance = 0
   划出一块内存                _owner   = null

③ 执行构造器               ④ 返回引用
   _owner   = "alice"          把这块内存的地址
   _balance = 100              存进栈上的 alice
```

```text
栈                          堆
+-------------+            +------------------------------+
| alice       |  ------->  | 对象头（同步块索引 + 方法表）  |
|  (一个地址)  |            | _balance = 100               |
+-------------+            | _owner   = ---> "alice"      |
                           +------------------------------+
```

四步里最容易忽略的是第 ② 步。CLR 拿到一块新内存时直接把所有位清零，所以字段在构造器跑之前就已经是 `0`、`false`、`null` 了。这解释了两件事：

1. 为什么 `_owner` 忘了赋值不会立刻报错，直到后面有人去读 `_owner.Length` 或调用它的方法时才抛 `NullReferenceException`。
2. 为什么值类型的默认值永远是零，第 8 章会用到这条。

## 引用相等：`==` 比的是地址

不给 `BankAccount` 写任何比较逻辑，然后造两个内容完全一样的账户：

```csharp
BankAccount a = new BankAccount("alice", 100m);
BankAccount b = new BankAccount("alice", 100m);
BankAccount c = a;

Console.WriteLine(a == b);
Console.WriteLine(a == c);
```

```text
False
True
```

`a` 和 `b` 的每个字段都一样，但在堆上占着两块不同的内存。`==` 对没重载运算符的类只比是不是同一块内存，所以是 `False`。`c = a` 只是把地址抄了一份，两个变量指向同一块内存，`a == c` 才是 `True`，通过 `c.Deposit(50m)` 改余额，`a` 看到的余额也跟着变。

这就是**引用语义**，变量存的是对象的地址，不是对象本身。第 8 章的 `struct` 会把这条规则整个翻过来。

## 对象图与 null

一个对象可以引用另一个对象。这些引用连起来，就是**对象图**（object graph）。

`null` 表示这个引用没指向任何对象，不是空对象，是什么都没有。对它调用任何实例成员都会炸：

```csharp
class Transfer
{
    private readonly BankAccount _from;
    private BankAccount _to;

    public Transfer(BankAccount from)
    {
        this._from = from;
        // _to 忘了赋值
    }

    public void Execute(decimal amount)
    {
        this._from.Deposit(amount);
        this._to.Deposit(amount);   // _to 还是 null
    }
}

class Program
{
    static void Main()
    {
        BankAccount alice = new BankAccount("alice", 100m);
        Transfer t = new Transfer(alice);
        t.Execute(10m);
    }
}
```

```text
Unhandled exception. System.NullReferenceException: Object reference not set to an instance of an object.
   at Transfer.Execute(Decimal amount)
```

`NullReferenceException` 只说明你以为手里有个对象，其实它是 `null`。排查时直接往前找，看这个引用是从哪来的、为什么没人给它赋值。

## 对象什么时候消失

`Main` 里 `new` 出来的 `alice` 账户不用手动 `free`，只要栈上的变量或静态字段还能顺着引用找到它（也就是「可达」），它就一直活着。一旦 `Main` 返回或 `alice` 改指别处，外面再也够不着它（两个账户互相引用也没用），它立刻变成垃圾。垃圾回收器（GC）会在某次分配需要空间时收走它，时机不可预测；等不了 GC 的资源留给第 18 章的 `IDisposable`。

## 深挖：对象长什么样

`BankAccount` 的对象在堆上大致是这么排的：

```text
+--------------------------------+
| object header                  |  同步块索引 + 方法表指针
+--------------------------------+
| _balance  (decimal, 16 字节)   |
+--------------------------------+
| _owner    (引用, 8 字节)       |  ---> 堆上的字符串对象
+--------------------------------+
```

几点说明，都是近似：

- 对象头里最重要的是**方法表指针**（method table pointer）。它指向这个类型的方法表，第 9 章讲多态时会再见到它。
- 字段顺序不保证和声明顺序一致。运行时会为了对齐重新排列，`decimal` 这种 16 字节的字段通常被挪到前面。
- 引用字段本身只占一个指针大小，字符串内容在另一块内存上。所以 `_owner` 让对象变大了 8 字节，实际的字符数组不算在里面。
- 空对象也不是零字节，最小也有对象头。这就是为什么「用小类代替一个 `int`」在热路径上是笔亏本买卖。

::: pitfall 在构造器里调用虚方法

```csharp
class Base
{
    public Base()
    {
        this.Init();      // 危险：这时子类的字段还没初始化
    }

    protected virtual void Init()
    {
    }
}

class Derived : Base
{
    private readonly string _name;

    public Derived()
    {
        this._name = "derived";
    }

    protected override void Init()
    {
        Console.WriteLine(this._name.Length);   // _name 还是 null
    }
}

class Program
{
    static void Main()
    {
        Derived d = new Derived();
    }
}
```

```text
Unhandled exception. System.NullReferenceException: Object reference not set to an instance of an object.
   at Derived.Init()
```

基类把 `Init` 标成 `virtual` 允许子类用 `override` 重写，但构造顺序是先跑基类构造器、再跑子类构造器。结果基类构造器里调用 `Init` 时，运行时直接分派到了子类的 `Derived.Init`，可这时 `Derived` 的构造器体还没执行，`_name` 还是 `null`，当场炸出 `NullReferenceException`。

这是面向对象里最经典的一个反直觉陷阱。构造器里不要调用可被子类重写的方法。真需要在对象构造完成后初始化，单独写一个 `Initialize()` 方法，让调用方构造完之后自己调。
:::

## 收束

`class` 把「状态」和「能对状态做的操作」绑成了一个单元。`new` 做四件事：分配、清零、构造、返回地址。变量里存的是地址，不是对象，所以 `==` 默认比地址，`null` 表示没有对象，GC 按可达性回收。

看到一个 `class`，先问它的字段在哪个对象上，再问谁能改它。[第 7 章](/guide/07-encapsulation)回答第二个问题，[第 8 章](/guide/08-struct)会把第一个问题反过来问一遍。

::: recap

- `class` 是引用类型：变量存地址，对象在堆上，多个变量可以共享同一个对象。
- `new` 的顺序是分配 → 清零 → 执行构造器 → 返回引用；字段在构造器跑之前已经是默认值。
- 不重载运算符时 `a == b` 比的是引用是否相同，不是内容是否相同。
- `readonly` 字段只能在声明处或构造器里赋值，这是编译器强制的不可变。
- 构造器里不要调用虚方法，因为子类的字段还没准备好。
:::

## 练习

1. 给 `BankAccount` 加一个 `TransferTo(BankAccount target, decimal amount)`：先 `Withdraw`，成功了再 `target.Deposit`。想想如果 `Deposit` 抛异常，钱会去哪。
2. 把 `_owner` 改成 `static`，跑一遍两个账户的例子，解释输出为什么变了。再改回来。
3. 给 `BankAccount` 加一个 `Merge(BankAccount other)` 方法，把 `other` 的余额转到自己身上，然后把 `other` 的余额清零。写完之后想一下：这个方法该不该存在？
