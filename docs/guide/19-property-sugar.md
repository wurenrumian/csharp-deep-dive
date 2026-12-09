---
title: 19. 属性与初始化器的糖
---

# 19. 属性与初始化器的糖

[第 7 章](/guide/07-encapsulation)你手写过 `private decimal _balance;` 和一整套 `get` / `set`，也拆过它们各自的职责。第 14 章的迭代器、第 15 章的委托都是同一个路子：先把机器拆开看清齿轮，再用语法糖装回去。

从这一章起，方向反过来。**允许用糖，前提是每颗糖你都认得它的原型。** 接下来六章，每一章都有一对代码：先放不加糖的版本，注明它来自前面哪一章，再放加糖的版本。最后把编译器替你补的那部分摊开。

语法糖就是你少打的那部分，由编译器替你补全。它省掉的是样板代码，契约一点没变：属性还是两个方法，初始化器还是顺序赋值，`var` 还是静态类型。

## 裸机写法：第 7 章的那只手

::: bare 第 7 章的手写属性
```csharp title="Program.cs"
using System;

class Account
{
    private string _owner;
    private decimal _balance;

    public Account(decimal opening)
    {
        this._owner = "未命名";
        this.Balance = opening;
    }

    public string Owner
    {
        get { return this._owner; }
        set
        {
            if (value == null)
            {
                throw new ArgumentNullException("value");
            }

            this._owner = value;
        }
    }

    public decimal Balance
    {
        get { return this._balance; }
        private set
        {
            if (value < 0m)
            {
                throw new ArgumentOutOfRangeException("value");
            }

            this._balance = value;
        }
    }

    public decimal Half
    {
        get { return this._balance / 2m; }
    }

    public void Deposit(decimal amount)
    {
        if (amount <= 0m)
        {
            throw new ArgumentOutOfRangeException("amount");
        }

        this.Balance = this._balance + amount;
    }
}

class Program
{
    static void Main()
    {
        Account a = new Account(100m);
        a.Owner = "alice";
        a.Deposit(50m);
        Console.WriteLine("户主 " + a.Owner + "，余额 " + a.Balance.ToString("0.00"));
        Console.WriteLine("Half = " + a.Half.ToString("0.00"));
    }
}
```

```text
户主 alice，余额 150.00
Half = 75.00
```
:::

这六十多行里，真正承载业务规则的只有几处：字段校验、`Half` 的除法、`Deposit` 的金额检查。其余全是把字段包一层属性的重复劳动。

## 语法糖：同一件事，少写三十行

::: sugar 自动属性与初始化器
```csharp title="Program.cs"
using System;
using System.Collections.Generic;
using System.Reflection;

class Account
{
    public string Id { get; }
    public string Owner { get; set; } = "未命名";
    public decimal Balance { get; private set; }
    public decimal Half => this.Balance / 2m;

    public Account(string id, decimal opening)
    {
        this.Id = id;
        this.Balance = opening;
    }

    public void Deposit(decimal amount)
    {
        if (amount <= 0m)
        {
            throw new ArgumentOutOfRangeException("amount");
        }

        this.Balance = this.Balance + amount;
    }
}

class Program
{
    static void Main()
    {
        Account a = new Account("A-1", 100m) { Owner = "alice" };
        a.Deposit(50m);
        Console.WriteLine("余额 " + a.Balance.ToString("0.00") + "，Half = " + a.Half.ToString("0.00"));

        List<int> xs = new List<int> { 1, 2, 3 };
        Console.WriteLine("xs.Count = " + xs.Count);

        Dictionary<string, int> stock = new Dictionary<string, int>
        {
            ["apple"] = 3,
            ["pear"] = 5
        };
        Console.WriteLine("stock[pear] = " + stock["pear"]);

        List<int> ys = new();
        ys.Add(7);
        Console.WriteLine("ys[0] = " + ys[0]);

        FieldInfo[] fields = typeof(Account).GetFields(BindingFlags.NonPublic | BindingFlags.Instance);
        for (int i = 0; i < fields.Length; i++)
        {
            Console.WriteLine("field: " + fields[i].Name);
        }
    }
}
```

```text
余额 150.00，Half = 75.00
xs.Count = 3
stock[pear] = 5
ys[0] = 7
field: <Id>k__BackingField
field: <Owner>k__BackingField
field: <Balance>k__BackingField
```
:::

对照裸机版本，这一版省掉了两个 `private` 字段声明、整段 `get`/`set` 方法体、构造器里给 `_owner` 赋默认值的那行，以及 `new` 之后单独给 `a.Owner` 赋值的那行。`{ get; }` 替代了 `readonly` 字段加只读属性，`{ get; set; } = "未命名";` 替代了字段、属性和构造器里的默认赋值。`new Account(...) { Owner = "alice" }` 把创建和赋值并成一句，`Half =>` 替代了带 `return` 的只读属性。

不过这版也丢了一样东西：`Owner` 和 `Balance` 的 `set` 校验没了。这正好划出了**自动属性的边界**——它不给你留插入写入逻辑的位置。只要赋值时要拦非法值，就得老老实实退回第 7 章的手写 `set`，自动属性并不能替代带校验的属性。

## 深挖一层：编译器补了什么

::: deep 自动属性 = 字段 + 两个方法
写下一个自动属性，编译器替你生成了一个隐藏字段（backing field）和两个存取方法（`get_` 与 `set_`）。`{ get; private set; }` 展开后相当于下面这样。字段名里的尖括号用来标记「这是编译器生成的名字」，防止和你自己写的字段撞名。

```csharp
// 近似还原。真实名字是 <Balance>k__BackingField
private decimal _balanceBackingField;

public decimal get_Balance()
{
    return this._balanceBackingField;
}

private void set_Balance(decimal value)
{
    this._balanceBackingField = value;
}
```

`private set` 变成了一个 `private` 的 `set_Balance` 方法。第 7 章那条规矩一点没变：读按字段语法，写按方法权限，只是方法改由编译器代写。

上面的反射输出就是证据：三个自动属性，对应三个 `<名字>k__BackingField` 字段。`Id` 只有 `get`，照样有一个隐藏字段来存值。编译产物里还会记录一条属性元数据（Property metadata），标明 `Balance` 的读方法是 `get_Balance`、写方法是 `set_Balance`。序列化、ORM、调试器和数据绑定都读这条元数据，它们看到的始终是属性。

`get_Balance` 终究是一次方法调用。JIT 编译器通常会把这种单行方法内联掉，运行时开销接近零，但并不保证永远为零。通过接口调用、虚属性，或没被内联的热路径里，它就是一次真实的方法调用。
:::

## 只读、`init` 与 `required`

| 写法 | 替代掉的手写模式 | 谁能在什么时候写 |
| --- | --- | --- |
| `{ get; }` | `readonly` 字段 + 只读属性 | 构造器里赋值，之后只读 |
| `{ get; init; }` | 构造器参数 + readonly 字段 | 构造器或对象初始化器里 |
| `{ get; private set; }` | 私有 setter | 类内部任何方法 |
| `{ get; set; }` | 公开 setter | 任何地方 |
| `required` | 构造器里检查 null 再抛 | 必须由对象初始化器提供（除非构造器标注 `[SetsRequiredMembers]`） |

`init`（C# 9）就是为对象初始化器准备的。没有它，想在 `new` 之后给属性赋一次值，就只能开放 `set`，之后任何地方都能随便改。有了 `init`，写入窗口就被收紧到对象构造完成之前。

`required`（C# 11）解决另一个老问题。五个必填参数的构造器没人愿意看，以前大家常写无参构造器加一堆 `set`，再在每个方法开头重复检查有没有漏赋。现在可以把必填约束直接写进类型：

```csharp
class Invoice
{
    public required string Number { get; init; }
    public decimal Amount { get; init; }
}
```

```csharp
Invoice inv = new Invoice { Amount = 88m };
```

```text
error CS9035: 必须在对象初始值设定项或属性构造函数中设置所需的成员'Invoice.Number'。
error CS8852: 只能在对象初始值设定项中或在实例构造函数或 "init" 访问器中的 "this" 或 "base" 上分配 init-only 属性或索引器 "Invoice.Amount"。
```

第一条是漏了 `required` 成员，第二条是对象建好后又去改 `init` 属性（`inv.Amount = 99m;`）。两条都在编译期拦住，运行时零开销。

## 对象初始化器：`new` 加一串赋值

```csharp
Account a = new Account("A-1", 100m) { Owner = "alice" };
```

展开后就是：

```csharp
Account a = new Account("A-1", 100m);
a.Owner = "alice";
```

除此之外没有别的动作。所以对象初始化器要求属性可写：`init` 和 `set` 都行，只有 `get` 不行。`required` 也靠它满足，编译器会在初始化器结束时检查每个必填成员是否都赋过值。初始化器里不能写方法调用也是同一个原因，它只是一串赋值语句，语法只接受「属性名 = 表达式」这一种形状。

## 集合初始化器与索引初始化器

```csharp
List<int> xs = new List<int> { 1, 2, 3 };
```

展开成：

```csharp
List<int> xs = new List<int>();
xs.Add(1);
xs.Add(2);
xs.Add(3);
```

它调用的是 `Add`，不是索引器。字典的两种写法行为因此不同：

```csharp
Dictionary<string, int> a = new Dictionary<string, int> { { "apple", 3 } };  // 调 Add，重复键抛异常
Dictionary<string, int> b = new Dictionary<string, int> { ["apple"] = 3 };   // 调索引器，重复键覆盖
```

第二种叫索引初始化器（C# 6），要求类型定义了索引器，展开后就是 `b["apple"] = 3`。索引器是带参数的属性（第 7 章提过），写值时编译成 `set_Item("apple", 3)`。

## 表达式体成员：一次求值还是一次调用

```csharp
public decimal Half => this.Balance / 2m;
```

它展开后相当于只读属性加上 `get { return this.Balance / 2m; }`，和裸机版本一模一样。它不是字段，也不会把算过的结果存起来。**每读一次，除一次。** 读十次就做十次除法。表达式体方法也一样，`public string Describe() => "账户 " + this.Id;` 每调一次执行一次。

两者长得像，信号不同。属性没有括号，读起来像在取数据；方法带括号，明确告诉调用方「这里要干活」。

换成时间最直观：

```csharp
public DateTime Now => DateTime.Now;
```

连读两次会拿到两个不同的值。你要是在别处写 `if (a.Now == a.Now)`，结果可能是 `false`。表达式体属性适合「从已有状态推导、开销可忽略」的值，不适合需要缓存的计算。

## 目标类型 `new` 与 `var`

```csharp
List<int> xs = new List<int>();   // 展开
List<int> ys = new();             // 糖：右边类型从左边推出来
```

`new()` 叫目标类型 `new`（C# 9），编译器看着左边的 `List<int>` 把右边补全。`var` 是反方向的省略，同样只在编译期生效：

```csharp
var n = 1;      // n 的类型是 int，编译期就定了
int m = 1;      // 完全一样
```

两行生成的中间语言（IL）一模一样。`var` 让编译器替你把类型写出来，运行时没有 `var`，反射也看不出区别。把 `var n = 1;` 传给 `M(int)` 和 `M(long)` 两个重载，编译器会直接选 `M(int)`，因为 `n` 的静态类型在编译期就锁死成了 `int`。

```csharp
var n = 1;
n = "s";
```

```text
error CS0029: 无法将类型"string"隐式转换为"int"
```

编译器一秒都没含糊过，含糊的是读代码的人。`var` 还有一条硬限制，只能用在局部变量上。字段的类型是类对外契约的一部分，不能靠上下文去猜。

## 三个坑

::: pitfall 半初始化的对象
```csharp
Order order = new Order { Id = "O-1", Amount = 100m, Customer = customer };
```

对象初始化器会展开成三次独立赋值，不是原子操作。中间任何一刻，`order` 都是一个只填了一半的壳。

单线程里通常没事，没人能在初始化器跑到一半时拿到引用。两种情况会出岔子：一是 setter 带副作用（比如注册进静态列表或发事件），第一次赋值就把对象暴露给了外部。二是多线程场景下，你在初始化器里把 `this` 传了出去。

**构造器和初始化器只做赋值，不做发布。** 需要把对象交给外部，等它建完整了再用显式方法发布。
:::

::: pitfall `var` 把返回类型的变化藏起来
```csharp
var account = repository.Find(id);
```

半年后有人把 `Find` 的返回类型从 `Account` 改成 `Account?` 或 `Task<Account>`。调用点一个字都不用改，编译可能照样过，报错却被推迟到了几行之后。显式写 `Account account = ...`，改动会在这一行立刻被拦住。

`var` 适合右边类型一眼就能看出来的场合，比如 `var list = new List<int>();`。右边是方法调用时，把类型写出来，等于给这行加了一条编译期断言。
:::

::: pitfall 计算属性看起来像字段
```csharp
public decimal Total => this.SumItems();

private decimal SumItems()
{
    decimal sum = 0m;
    for (int i = 0; i < this._items.Count; i++)
    {
        sum += this._items[i].Price;
    }
    return sum;
}
```

写的人容易忘了它是方法，读的人更会把它当成字段，于是在循环里读它一千次。如果它内部遍历一百个元素，这就是十万次迭代。属性不会自动缓存，除非你自己存下来。名字像名词的成员，最容易让人忘记背后在跑代码。
:::

第 25 章还会细讲两个减噪的工程语法：`global using` 把常用命名空间集中声明一次，文件范围命名空间（`namespace Foo;`）省掉一层缩进。它们都只影响源文件写法，不影响编译结果。

## 收束

语法糖把样板压掉了，底层契约没变：属性还是两个方法加一条元数据，初始化器还是顺序赋值，`var` 还是静态类型。

什么时候该用糖，判断标准很简单。**你能不能在脑子里把它展开？** 能，就放心用；不能，先写裸机版本，看清了再省。

::: recap

- 自动属性 = 编译器命名的 backing field（`<Balance>k__BackingField`）+ `get_X` / `set_X` 两个方法。
- `{ get; }`、`{ get; init; }`、`required` 各自替代一种手写模式，都是编译期约束。
- 对象初始化器展开成 `new` 加逐个赋值，要求成员可写，也因此不是原子操作。
- 集合初始化器调 `Add`，索引初始化器调 `set_Item`，重复键上行为不同。
- 表达式体属性每次求值，表达式体方法每次调用；`var` 与 `new()` 只影响编译期。
:::

## 练习

1. 把本章 `Account` 的 `Balance` 改成 `{ get; init; }`，想想为什么这个设计是错的。再把 `Deposit` 改成返回一个新对象，看看调用方要改多少行。
2. 写一个 `Order`，用 `required` 标记 `Id` 和 `Amount`，用 `init` 标记 `CreatedAt`。故意漏掉一个必填成员，抄下编译器给的错误码。
3. 给 `Half` 加一个缓存字段，让连续读一万次只做一次除法。用 `Stopwatch` 量改写前后的差距，再想想这笔优化值不值得。
