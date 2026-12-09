---
title: 10. 继承的边界与组合
---

# 10. 继承的边界与组合

[第 9 章](/guide/09-interface)用接口把 `PrintArea` 和具体形状拆开了，但接口只给签名，不给代码。

`Circle` 和 `Rectangle` 都需要一个名字、一段描述。这些实现是一样的，接口没法共享。于是你面对两条路：复制两份，或者用继承。

继承看起来刚好：圆形**是一种**形状，形状有名字，圆形继承名字。

## 问题

复制这条路的代价很容易低估。两个类各写一份 `Describe()`，格式一改就要改两处；加第三种形状时抄第三份，然后漏掉其中一处。

问题在于同一段逻辑在代码库里有了多个副本，以后要改，你得记得所有副本在哪。

继承把共同的字段和方法提到基类，子类只写自己的部分。

## 裸机写法

```csharp title="Program.cs"
using System;

class Shape
{
    protected readonly string _name;

    public Shape(string name)
    {
        this._name = name;
    }

    public virtual string Describe()
    {
        return "形状：" + this._name;
    }

    public virtual double Area()
    {
        return 0.0;
    }
}

class Circle : Shape
{
    private readonly double _radius;

    public Circle(double radius) : base("圆")
    {
        this._radius = radius;
    }

    public sealed override string Describe()
    {
        return base.Describe() + "，半径 " + this._radius;
    }

    public override double Area()
    {
        return 3.14159265358979 * this._radius * this._radius;
    }
}

class Rectangle : Shape
{
    private readonly double _width;
    private readonly double _height;

    public Rectangle(double width, double height) : base("矩形")
    {
        this._width = width;
        this._height = height;
    }

    public override double Area()
    {
        return this._width * this._height;
    }
}

class Program
{
    static void Main()
    {
        Shape a = new Circle(1.0);
        Shape b = new Rectangle(2.0, 3.0);

        Console.WriteLine(a.Describe());
        Console.WriteLine(b.Describe());
        Console.WriteLine(a.Area().ToString("0.00"));
    }
}
```

```text
形状：圆，半径 1
形状：矩形
3.14
```

`Rectangle` 没有重写 `Describe`，直接用基类那份。`Circle` 重写了，并且用 `base.Describe()` 把基类的版本接在自己前面。

## 逐行拆解

### virtual 是「允许被改」，override 是「我改了」

基类写 `public virtual string Describe()`，表示这个方法有默认实现，子类可以换掉。子类写 `public override string Describe()`，表示自己换掉了它。

两个关键字必须成对出现。子类漏了 `override`，那就是新方法，不是重写，行为完全不同（下面马上演示）。

`override` 还有一层保护：签名写错（比如少个参数）会直接编译失败，不会悄悄变成一个新方法。

`base.Describe()` 调的是基类那份实现，不是递归，方便你在原有结果上追加内容。基类定框架、子类填细节，这就是**模板方法**（template method）的雏形。

`_name` 声明成 `protected`，类自己和子类能访问，外部不行。它比 `private` 松、比 `public` 紧，对应「家族内部可见」。

### 同一行代码，两种结果

`virtual` 和不加 `virtual` 的差别，用一个最小例子看得最清楚：

```csharp
using System;

class Base
{
    public void Show() { Console.WriteLine("Base.Show"); }

    public virtual void ShowVirtual() { Console.WriteLine("Base.ShowVirtual"); }
}

class Derived : Base
{
    public new void Show() { Console.WriteLine("Derived.Show"); }

    public override void ShowVirtual() { Console.WriteLine("Derived.ShowVirtual"); }
}

class Program
{
    static void Main()
    {
        Base b = new Derived();
        b.Show();
        b.ShowVirtual();
    }
}
```

```text
Base.Show
Derived.ShowVirtual
```

`b` 里装的是一个 `Derived` 对象，可 `b.Show()` 打印的是 `Base.Show`。

因为 `Show` 不是 `virtual`。编译器看 `b` 的声明类型是 `Base`，在编译期就直接绑定到 `Base.Show`，运行时不会按实际类型查方法表。这叫**编译期绑定**。

`ShowVirtual` 是 `virtual`，运行时会按对象的实际类型查方法表，于是走到 `Derived.ShowVirtual`。这叫**运行期绑定**。

`Derived.Show` 前面的 `new` 表示**隐藏**（hiding），告诉编译器你清楚自己遮蔽了基类成员，别报警告 CS0108。去掉 `new` 行为完全一样，只是多一条警告。**非虚方法看变量的声明类型，虚方法看对象的实际类型。**

### sealed：把扩展点关掉

`public sealed override string Describe()` 里的 `sealed`，表示「我重写了，并且到此为止，我的子类不许再改」。

`sealed` 也能加在类上：`sealed class Circle`，这个类不能被继承。

把类标成 `sealed` 不是洁癖。允许继承就等于让子类依赖你的 `protected` 成员、虚方法和构造器顺序。事后一改基类内部实现，就可能把子类改坏。`System.String` 就是 `sealed` 的，你没法写 `class MyString : string` 给它加 `TrimAll()`，要加行为只能靠组合或第 21 章的扩展方法。

## 继承的真实成本

继承有个要命的地方，名字叫**脆弱基类问题**（fragile base class problem）。

版本一，一切正常。基类负责导出，子类想统计写了多少行，于是重写 `Write` 加了个计数器：

```csharp
class Exporter
{
    public void Export(string row)
    {
        this.Write(row);
    }

    protected virtual void Write(string row)
    {
        Console.WriteLine(row);
    }
}

class CountingExporter : Exporter
{
    private int _lines;

    protected override void Write(string row)
    {
        this._lines = this._lines + 1;
        base.Write(row);
    }

    public int Lines { get { return this._lines; } }
}
```

`CountingExporter` 的假设是：每导出一行，`Write` 被调用一次，所以 `Lines` 等于导出的行数。这个假设今天是成立的。

::: pitfall 基类加一行，子类就错了

版本二，基类作者想在导出时加个表头：

```csharp
public void Export(string row)
{
    this.Write("== 报表 ==");   // 新增的一行
    this.Write(row);
}
```

基类只加了一行，一行代码都没删。子类一个字都没改。但 `CountingExporter.Lines` 现在每次导出加 **2**，导出十行就是二十。

没有任何编译错误，没有任何异常。`CountingExporter` 的作者第二天看到报表数字翻倍，会先怀疑数据库，再怀疑时区，最后才怀疑到这一行。

`Export` 内部调用了虚方法 `Write`，而 `Write` 已经被子类换掉了。基类多加一行表头，以为只是多打一行字，实际却多触发了一次子类的计数。基类不知道谁会重写，子类不知道基类何时调用。两边单独改都没错，合在一起就坏了，这就是**虚方法造成的双向耦合**。
:::

## 换成组合

`Exporter` 负责排版，「统计写了多少行」是另一个关注点，两件事本来就不该绑在同一棵继承树里。

```csharp title="Program.cs"
using System;

interface IWriter
{
    void Write(string line);
}

class ConsoleWriter : IWriter
{
    public void Write(string line) { Console.WriteLine(line); }
}

class CountingWriter : IWriter
{
    private readonly IWriter _inner;
    private int _lines;

    public CountingWriter(IWriter inner) { this._inner = inner; }

    public int Lines { get { return this._lines; } }

    public void Write(string line)
    {
        this._lines = this._lines + 1;
        this._inner.Write(line);
    }
}

class Exporter
{
    private readonly IWriter _writer;

    public Exporter(IWriter writer)
    {
        this._writer = writer;
    }

    public void Export(string row)
    {
        this._writer.Write("== 报表 ==");
        this._writer.Write(row);
    }
}

class Program
{
    static void Main()
    {
        CountingWriter writer = new CountingWriter(new ConsoleWriter());
        Exporter exporter = new Exporter(writer);

        exporter.Export("第一行");
        exporter.Export("第二行");

        Console.WriteLine("一共写了 " + writer.Lines + " 行");
    }
}
```

```text
== 报表 ==
第一行
== 报表 ==
第二行
一共写了 4 行
```

现在 `Lines` 的定义很明确，就是**经过这个 writer 的行数**。`Export` 多写一行表头，`Lines` 就加一，没有歧义。`Exporter` 完全不知道有人在数行，它只管往 `IWriter` 里写，数不数、数什么、数到哪去，都是外面的事。

### 行数与可测试性

| | 继承版 | 组合版 |
| --- | --- | --- |
| 代码行数 | 12 行基类 + 12 行子类（共 25 行） | 41 行，1 个接口 + 3 个小类 |
| 加一种行为 | 新子类，且依赖基类内部调用顺序 | 新 `IWriter` 实现，互不影响 |
| 测试 | 得捕获控制台输出 | 注入一个假 writer，直接断言 |
| 耦合方向 | 子类依赖基类实现细节 | `Exporter` 只依赖一个方法签名 |

组合版多了 16 行，换来的是 `Exporter` 不再有子类，没人能通过重写把它改坏。

测试上的差别更明显。继承版想验证「导出两行，计数是二」，得先拦住跑到控制台的输出。组合版只要写一个假 `IWriter`，把 `Write` 收到的字符串存进字段就行。不用起控制台、文件、数据库或网络，整段逻辑就能单独跑一遍。第 28 章会把这种**可测试性**做法系统化。

## 判断清单

该继承的时候：

- **真的是 is-a，而且契约稳定。** 三角形是一种形状，`MemoryStream` 是一种 `Stream`。
- **你需要共享实现，而且这些实现不会频繁改。** 基类的每个 `virtual` 都是给未来所有子类的承诺。
- **框架要求。** 异常类型必须继承 `Exception`，这时候没得选。

该组合的时候：

- **你只是想复用代码。** 「我有一个 logger」和「我是一个 logger」是两件事。
- **你想给已有类型加行为。** 继承改不了别人的类，包装器可以。
- **基类会变。** 需求还在动的模块，别让它成为别人的基类。
- **你数不清子类会有几个。** 数不清就意味着你没法验证每个子类的行为。

**默认用组合，需要继承的时候再继承。** 继承的错误往往静默发生，组合的问题通常在写构造器参数时就暴露了。

## 收束

继承是 C# 里最强的耦合。就像前面的 `Exporter`，基类在 `Export` 里只多加了一行 `this.Write("== 报表 ==");`，子类的 `CountingExporter.Lines` 计数就莫名翻倍，编译器全程不报一个错。写下 `class B : A`，子类就会替基类将来的每一次内部改动买单。

大多数时候两个类之间是「拥有」，不是「是一种」。第 26 章会把这条判断变成一行构造器参数，把需要的东西传进来，别靠继承去拿。

::: recap

- `virtual` 允许重写，`override` 执行重写，`base` 调用基类那份实现；两个关键字必须成对。
- 非虚方法按变量的编译期类型绑定，虚方法按对象的运行时类型绑定。
- 虚方法让基类和子类双向耦合：基类不知道谁重写了，子类不知道基类何时调用。
- 组合把「一个关注点」变成一个可注入的对象，代价是十几行样板，换来的是不被破坏的边界。
- 默认组合，需要时再继承；`sealed` 能提前把继承这扇门关死。
:::

## 练习

1. 把 `Shape.Area()` 改成 `abstract`，看看 `Rectangle` 和 `Circle` 需要改什么。再想：`Shape` 里那个返回 `0.0` 的默认实现，本来就是对的吗？
2. 给 `CountingWriter` 加一个 `Reset()`。然后想：如果它是 `ConsoleWriter` 的子类，这个 `Reset` 会不会影响别人？
3. 写一个 `PrefixWriter`，构造时接收一个前缀和一个 `IWriter`，`Write` 时先加前缀再转发。把它和 `CountingWriter` 套在一起，观察两个包装器的顺序会不会影响输出。
