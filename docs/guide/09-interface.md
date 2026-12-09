---
title: 9. interface、抽象类与多态
---

# 9. interface、抽象类与多态

需求很小，写一个方法打印任意图形的面积。

圆、矩形、三角形，各有各的算法。方法签名的参数类型该写什么？

`Circle`？那矩形就进不来。`object`？那进来之后得先判断它到底是什么。两个都不对。

## 问题

最笨的办法是给每种形状各写一个方法：`PrintCircleArea(Circle c)` 一个，`PrintRectangleArea(Rectangle r)` 一个，第三个形状再加一个。方法体一模一样，只有参数类型不同。

两个问题，都不小。

**每加一种形状，就得加一个方法。** `PrintArea` 没法封闭，业务方每上一个新图形，打印模块就要重新发布一次。

**方法名开始爆炸。** 三个形状三个名字，调用方还得先判断类型再挑名字。等于把「你是什么形状」这个知识，从对象内部搬到了每一个调用点。

真正想要的是一个方法，参数只要求「能算面积」，方法体里算出来就打印，不管它到底是圆还是矩形。C# 里「能做什么」写在 `interface` 里。

## 裸机写法

```csharp title="Program.cs"
using System;

interface IShape
{
    double Area();
}

class Circle : IShape
{
    private readonly double _radius;

    public Circle(double radius) { this._radius = radius; }

    public double Radius { get { return this._radius; } }

    public double Area()
    {
        return 3.14159265358979 * this._radius * this._radius;
    }
}

class Rectangle : IShape
{
    private readonly double _width;
    private readonly double _height;

    public Rectangle(double width, double height)
    {
        this._width = width;
        this._height = height;
    }

    public double Area()
    {
        return this._width * this._height;
    }
}

class Program
{
    static void PrintArea(IShape shape)
    {
        Console.WriteLine(shape.Area().ToString("0.00"));
    }

    static void Main()
    {
        IShape a = new Circle(1.0);
        IShape b = new Rectangle(2.0, 3.0);

        PrintArea(a);
        PrintArea(b);
    }
}
```

```text
3.14
6.00
```

`PrintArea` 从头到尾不知道 `Circle` 和 `Rectangle` 的存在，只知道传进来的东西有一个 `Area()`。

同一行代码按对象的实际类型走不同的实现，这就是**多态**（polymorphism）。

## 逐行拆解

### 接口只写「有什么」，不写「怎么做」

`interface IShape` 里只有一行 `double Area();`，没有方法体、字段和构造器。语言规定接口不能存状态，它只描述**契约**（contract），承诺能调用 `Area()` 并返回一个 `double`。至于怎么算，每个实现类自己决定。

接口名习惯以 `I` 开头，`IDisposable`、`IEnumerable`、`IComparable` 都是这样。这不是语法要求，但整个 .NET 生态都这么约定。

### `: IShape` 不是继承，是实现

`class Circle : IShape` 里的冒号，对类表示继承，对接口表示**实现**（implementation）。两者语法相同，语义不同，接口不给现成代码，只给你一份义务。

义务是有代价的，`Circle` 里必须有一个 `public double Area()`，签名完全一致。少一个、参数不对、返回类型不对、可见性不是 `public`，都编译不过。

`Area()` 前面的 `public` 不能省。接口成员默认公开，实现它的方法也必须公开，你没法偷偷实现一个接口。

### 多态是怎么发生的

```csharp
IShape a = new Circle(1.0);   // 接口变量装一个 Circle 的引用
IShape b = new Rectangle(2.0, 3.0);
PrintArea(a);
```

`a` 的静态类型是 `IShape`，编译器只生成虚调用指令 `callvirt IShape.Area`，把「调哪个实现」留到运行时查对象头：

```text
                   栈                      堆
            +-------------+        +------------------------+
   a  --->  |  引用        |  --->  | 对象头：方法表指针 -----+---+
            +-------------+        | _radius = 1.0          |   |
                                   +------------------------+   |
                                                                v
                                              +----------------------------+
                                              | Circle 的方法表             |
                                              |  IShape.Area -> Circle.Area |
                                              |  ToString    -> ...        |
                                              +----------------------------+
```

顺着这条指针链，运行时在接口映射（interface map）里找到对应槽位，跳进真正的实现。

同一行 `shape.Area()`，传圆就调 `Circle.Area`，传矩形就调 `Rectangle.Area`。**分派依据是对象的实际类型，不是变量的声明类型。**

### 一个类可以实现多个接口

接口之间是并列的，一个类想承诺几个契约就承诺几个：

```csharp
interface IShape
{
    double Area();
}

interface IPrintable
{
    void Print();
}

class Square : IShape, IPrintable
{
    private readonly double _side;

    public Square(double side) { this._side = side; }

    public double Area() { return this._side * this._side; }

    public void Print() { Console.WriteLine("正方形 边长 " + this._side); }
}
```

这是接口比抽象类灵活的地方：C# 的类只能有一个基类，但接口数量不限。

## 抽象类：另一条路

接口不能有状态。可「形状」这个东西明显需要状态——每个形状都有名字。

```csharp
abstract class Shape
{
    protected readonly string _name;

    protected Shape(string name) { this._name = name; }

    public string Name { get { return this._name; } }

    public abstract double Area();
}

class Triangle : Shape
{
    private readonly double _base;
    private readonly double _height;

    public Triangle(double baseLength, double height) : base("三角形")
    {
        this._base = baseLength;
        this._height = height;
    }

    public override double Area() { return this._base * this._height / 2.0; }
}
```

两个新东西：

- `abstract` 类不能 `new`，`new Shape("x")` 直接编译不过。它是个半成品，只用来被继承。
- `abstract` 方法没有方法体，子类必须用 `override` 补上，否则子类也得是 `abstract`。

抽象类是「是什么」的建模：三角形**是一种**形状，它共享形状的名字，也要遵守形状的接口。

## interface 还是 abstract class

| | `interface` | `abstract class` |
| --- | --- | --- |
| 实例字段 | 不能有 | 可以有 |
| 构造器 | 不能有 | 可以有 |
| 方法实现 | 默认没有（C# 8 起允许默认实现，主要给库作者演进 API 用） | 可以有具体方法，也可以有抽象方法 |
| 能继承几个 | 一个类可以实现任意多个接口 | 一个类只能继承一个基类 |
| 语义 | 能做什么 | 是什么 |
| 加新成员 | 会破坏所有实现类 | 加具体方法不破坏子类 |

给已经发布的接口加一个方法，所有实现类立刻编译失败。给抽象类加一个带默认实现的方法，子类什么都不用改。所以库作者偏爱抽象类，调用方偏爱接口。第 26 章讲依赖注入（DI）时，你会看到容器里注册的几乎都是接口。

## 显式接口实现

如果两个接口有同名成员，一个类可以实现两次：

```csharp
interface IEnglish
{
    string Greet();
}

interface IChinese
{
    string Greet();
}

class Speaker : IEnglish, IChinese
{
    string IEnglish.Greet() { return "hello"; }

    string IChinese.Greet() { return "你好"; }
}

class Program
{
    static void Main()
    {
        Speaker s = new Speaker();
        IEnglish en = s;
        IChinese zh = s;

        Console.WriteLine(en.Greet());
        Console.WriteLine(zh.Greet());
    }
}
```

```text
hello
你好
```

`string IEnglish.Greet()` 前面没有 `public`，叫**显式接口实现**（explicit interface implementation）。它生成的成员是私有的，在 `Speaker` 上根本看不见，`s.Greet()` 编译不过，必须先转成某一个接口。它适合两种场景：

- 两个契约的方法名撞了，语义还不一样。
- 你不想让这个成员暴露在类的公开成员里，只有拿着接口的人才能用。

第二条在框架代码里很常见，代价是调试时看不到它，用起来也绕。

## is 和 as

拿到一个 `IShape`，有时确实需要知道它具体是什么。

```csharp
static void Describe(IShape shape)
{
    Circle c = shape as Circle;
    if (c != null)
    {
        Console.WriteLine("圆，半径 " + c.Radius);
        return;
    }

    Console.WriteLine("不是圆");
}
```

`as` 尝试转换，成功就返回那个引用，失败返回 `null`，**不抛异常**。`is` 只回答是不是，返回 `bool`，所以 `if (shape is Circle)` 只告诉你结论，不给你转换后的引用。

按本书前 18 章不用语法糖的约定，这里用 `as` 加判空，一次类型检查就够了；先 `is` 再强转等于查了两遍。C# 7 起 `is` 模式匹配（比如 `if (shape is Circle c)`）同样只查一次类型，现代代码更常用它。另外 `as` 只能用在引用类型和可空类型上，`shape as int` 编译不过，因为失败时它没法返回 `null`。

::: pitfall 胖接口，和「一人一个接口」

一个接口塞进太多东西，实现类就被迫说谎：

```csharp
interface IWorker
{
    void Work();
    void Eat();
    void Sleep();
    void Report();
}

class Robot : IWorker
{
    public void Work() { Console.WriteLine("干活"); }

    public void Eat() { }

    public void Sleep() { }

    public void Report() { }
}
```

机器人不吃饭、不睡觉。可它签了 `IWorker` 这份契约，只能交三个空方法。

空方法不是实现，是在糊弄调用方。调用方以为这个方法能干活，跑起来却什么也没发生；更糟的版本是 `throw new NotImplementedException()`，把编译期就能发现的错误推到了运行时。正确做法是把接口拆成 `IWorkable`、`IFeedable`、`IRestable`，机器人只实现第一个。**接口应该窄，窄到每个成员都真的被用到。**

另一个反模式相反：为每个类抽一个接口。

```csharp
interface IUserService
{
    string Get(int id);
}
```

如果它只有一个实现 `UserService`，也没有测试替身的需求，这个接口就是纯噪音。它没有隔离任何东西，只让每次调用多写一个类型名。

**接口应该由调用方的需要驱动，不是由实现方。** `PrintArea(IShape)` 需要一个「能算面积」的参数，所以才有了 `IShape`；`Circle` 本身不需要接口。`UserService` 需要接口，也是因为 `UserController` 想在不连数据库的情况下测试它。没人需要替换，就没必要写接口。
:::

## 收束

接口让调用方只依赖行为。`PrintArea` 只认「有 `Area()` 这个方法」，不管传进来的是不是圆。依赖够窄，你明年才写的新形状、测试时临时造的假对象，都能直接进来。

第 26 章的依赖注入就建在这上面，把一个类**需要什么**写进构造器参数，具体给谁交给外面。

::: recap

- `interface` 是契约：只有签名，没有状态，实现类必须公开地满足全部成员。
- 多态的分派依据是对象的实际类型；接口变量装的是引用，调用时走方法表。
- 抽象类能有字段和实现，接口不能；一个类只能继承一个类，但能实现多个接口。
- 显式接口实现让同名成员共存，代价是这个成员在类上不可见。
- 接口由调用方的需要驱动。窄接口、有真实替换需求的接口才值得写。
:::

## 练习

1. 给 `IShape` 加一个 `double Perimeter()`。想想这个改动会让几个文件编译失败，抽象类版本呢？
2. 写一个 `Triangle` 实现 `IShape`，再用 `PrintArea` 打印它。`PrintArea` 需要改吗？
3. 把 `IShape` 拆成 `IShape` 和 `INamed`，只让需要名字的形状实现 `INamed`。然后写一个 `PrintName(object o)`，用 `as` 判断它有没有名字。这样做比把 `Name` 塞进 `IShape` 好在哪？
