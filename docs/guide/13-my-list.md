---
title: 13. 手写 MyList&lt;T&gt;
---

# 13. 手写 MyList&lt;T&gt;

第 11 章你为了让数组多装一个成绩，写了三行：`new`、`Array.Copy`、换引用。第 12 章你把类型变成了参数，`Stack<T>` 里终于不用装箱了。现在把这两件事合起来，写一个能一直 `Add`、不用自己管容量、元素类型随便的容器。

## 问题

要让容器能一直 `Add`，它内部得解决五件事：

1. **数据住在哪**：一块底层数组，长度可以比实际元素多。
2. **现在装了几个**：单独维护一个计数，不能靠数组长度推断。
3. **装满了怎么办**：分配更大的数组，把旧元素搬过去。
4. **怎么防止 `list[3]` 越界**：每次按下标读写时检查范围。
5. **元素删掉后槽位怎么办**：把旧位置清空，让 GC 能回收它指向的对象。

第 5 条最容易漏掉，漏掉就会造成内存泄漏。

## 裸机写法

```csharp
using System;
using System.Collections.Generic;

class MyList<T>
{
    private T[] _items;
    private int _count;
    private int _version;

    public MyList()
    {
        _items = new T[4];
        _count = 0;
        _version = 0;
    }

    public int Count
    {
        get { return _count; }
    }

    public int Capacity
    {
        get { return _items.Length; }
    }

    public T this[int index]
    {
        get
        {
            if (index < 0 || index >= _count)
            {
                throw new ArgumentOutOfRangeException("index");
            }
            return _items[index];
        }
        set
        {
            if (index < 0 || index >= _count)
            {
                throw new ArgumentOutOfRangeException("index");
            }
            _items[index] = value;
            _version++;
        }
    }

    public void Add(T item)
    {
        if (_count == _items.Length)
        {
            Grow();
        }
        _items[_count] = item;
        _count++;
        _version++;
    }

    private void Grow()
    {
        int newCapacity = _items.Length == 0 ? 4 : _items.Length * 2;
        T[] bigger = new T[newCapacity];
        Array.Copy(_items, bigger, _count);
        _items = bigger;
    }

    public void RemoveAt(int index)
    {
        if (index < 0 || index >= _count)
        {
            throw new ArgumentOutOfRangeException("index");
        }
        _count--;
        Array.Copy(_items, index + 1, _items, index, _count - index);
        _items[_count] = default(T);
        _version++;
    }

    public bool Contains(T item)
    {
        return IndexOf(item) >= 0;
    }

    public int IndexOf(T item)
    {
        EqualityComparer<T> comparer = EqualityComparer<T>.Default;
        for (int i = 0; i < _count; i++)
        {
            if (comparer.Equals(_items[i], item))
            {
                return i;
            }
        }
        return -1;
    }

    public void Clear()
    {
        Array.Clear(_items, 0, _count);
        _count = 0;
        _version++;
    }
}

class Program
{
    static void Main()
    {
        MyList<int> list = new MyList<int>();
        int last = list.Capacity;

        for (int i = 1; i <= 20; i++)
        {
            list.Add(i * 10);
            if (list.Capacity != last)
            {
                Console.WriteLine("count=" + list.Count + " capacity=" + list.Capacity);
                last = list.Capacity;
            }
        }

        Console.WriteLine("list[0]=" + list[0] + " list[19]=" + list[19]);
        Console.WriteLine("contains 50: " + list.Contains(50));
        Console.WriteLine("index of 50: " + list.IndexOf(50));

        list.RemoveAt(0);
        Console.WriteLine("after RemoveAt(0) first=" + list[0] + " count=" + list.Count);

        list.Clear();
        Console.WriteLine("after Clear count=" + list.Count + " capacity=" + list.Capacity);

        try
        {
            Console.WriteLine(list[0]);
        }
        catch (ArgumentOutOfRangeException ex)
        {
            Console.WriteLine("caught: " + ex.GetType().Name);
        }
    }
}
```

```text
count=5 capacity=8
count=9 capacity=16
count=17 capacity=32
list[0]=10 list[19]=200
contains 50: True
index of 50: 4
after RemoveAt(0) first=20 count=19
after Clear count=0 capacity=32
caught: ArgumentOutOfRangeException
```

看前三行输出，元素加到第 5、9、17 个时触发扩容，容量从 4 跳到 8、16、32，每次直接翻倍。

### 三个字段

- `_items` 是底层数组，比 `_count` 长，多出来的是预留空间。
- `_count` 是当前装了几个元素（逻辑长度）。`Count` 永远读它，不读 `_items.Length`。
- `_version` 是修改计数。现在没人读它，第 14 章的迭代器会拿它检查遍历期间集合有没有被修改。

构造器给初始容量 4。太小会让前几十次 `Add` 频繁扩容，太大又会让大多数列表一直用不满。

### `Count` 与索引器

`Count` 是手写的只读属性，只有 `get` 没有 `set`，外部改不了（第 7 章的规矩：能不改的就不给改）。如果 `Count` 可写，调用方把它设成 100 而实际只有 3 个元素，索引器的边界检查立刻失效。

索引器 `this[int index]` 让对象能用方括号访问，编译后就是两个方法 `get_Item` 和 `set_Item`。`get` 和 `set` 都做同一条检查：`index < 0 || index >= _count`。少写一个会有两种后果：`index >= _items.Length` 会被托管数组拦下，抛 `IndexOutOfRangeException`，不会覆写别的对象内存。但 `_count <= index < _items.Length` 会静默写进预留区，读出来是 `default(T)` 且不报任何错，这种才最难查。

### `Add` 与扩容

`Add` 只有三步，顺序不能换。先看数组满没满，`_count == _items.Length` 就调 `Grow()`；再把元素写到 `_items[_count]`；最后 `_count++`。先加计数再写，元素就会写歪一格。

`Grow()` 把第 11 章的扩容代码包成了方法：容量翻倍、`new` 新数组、`Array.Copy` 搬 `_count` 个元素、换掉引用。容量翻倍是为了保住时间复杂度，下一节算账。

## 扩容的账：为什么 Add 是 O(1)

初始容量 4，一直往里 `Add`。前 4 次直接往空位里放，一次搬移都没有。第 5 次放不下，容量翻倍，把原来的 4 个元素搬到 8 个新格子里；第 9 次再把 8 个搬到 16 个格子里，搬的量就是旧的 `_count`：

```text
Add 序号   容量   本次搬移   累计搬移
1 - 4      4      0          0
5          8      4          4
6 - 8      8      0          4
9          16     8          12
10 - 16    16     0          12
17         32     16         28
```

加到第 n 个元素时，假设总共搬了 S 个元素。每次容量翻倍，要搬的分别是 4、8、16、……、2^m，其中 2^m 是最后一次翻倍前旧数组的格子数，肯定不超过 n。把历次搬移加起来，是个等比数列：

```text
S = 4 + 8 + 16 + ... + 2^m
  = 2^(m+1) - 4
  ≤ 2n - 4
  < 2n
```

这四行算下来只有一个意思：最后一次翻倍时，前面所有次搬移加起来还没这一次多，总搬移数永远不到 2n。加上每个元素放进新格子的 n 次写入，n 次 `Add` 的总操作数不到 3n。

摊到每次 `Add` 上，平均工作量是常数。第 5、9、17 次确实要搬完整块旧数组，但紧跟着的大段空位把这次开销摊平了。把一连串操作的总成本平摊到单次上，叫均摊分析（amortized analysis），`Add` 靠这个拿到均摊 O(1)。

换成每次扩容只加 1 个格子，第 i 次 `Add` 要搬 i-1 个元素。累计搬移次数是 `n(n-1)/2`，n = 1000 时要搬 499500 次，随 n 平方增长，列表越大越慢。

所有真实动态数组都按倍数扩容，靠的就是这笔账。

## `RemoveAt`：搬移与清空

```csharp
public void RemoveAt(int index)
{
    if (index < 0 || index >= _count)
    {
        throw new ArgumentOutOfRangeException("index");
    }
    _count--;
    Array.Copy(_items, index + 1, _items, index, _count - index);
    _items[_count] = default(T);
    _version++;
}
```

三行关键代码，各解决一个问题。

**`_count--`**：先减逻辑长度，`_count - index` 就刚好是后面要往左搬的元素个数。删掉 `list[2]`，下标 3 到末尾的都要往前挪一格。

**`Array.Copy`**：五个参数依次是源数组、源起始下标、目标数组、目标起始下标、元素个数。这里的源和目标**是同一个数组且区间重叠**，`Array.Copy` 会自动选对复制方向。向左搬（如 `RemoveAt`）从前往后复制是安全的，源下标始终大于目标下标，不会覆盖还没读到的元素。向右搬（如 `Insert`）才必须从后往前复制，从前往后会把相邻元素踩掉。

**`_items[_count] = default(T)`**：这行最容易漏掉，也最危险。不清空的话，末尾槽位还攥着旧对象的引用，只要数组没释放，那个逻辑上已经删掉的对象就永远回收不掉。对 `MyList<byte[]>` 这种装大对象的列表，这直接就是内存泄漏。泛型编译期不知道 `T` 是值类型还是引用类型，只能一律清空：值类型写 0 没坏处，引用类型刚好断开引用。

## `Contains` 为什么不能用 `==`

第 12 章那个坑在这里出现了。`_items[i] == item` 编译不过，因为 `==` 是可重载运算符，编译器不知道 `T` 有没有定义它。

就算能编译，语义也不对。`string` 的 `==` 按内容比，`object` 的 `==` 按引用比。你要比的是「值相等」，不是「同一个对象」，得交给类型自己判断：

```csharp
EqualityComparer<T> comparer = EqualityComparer<T>.Default;
bool same = comparer.Equals(_items[i], item);
```

这个比较器会自动选策略：`T` 实现了 `IEquatable<T>` 就调它的 `Equals`，否则调 `object.Equals` 虚方法，值类型还能走逐位比较的快路径。

`IndexOf` 负责找下标，找不到返回 -1。`Contains` 直接调 `IndexOf`，共用一套相等判断，两边行为永远一致。

`Clear` 用 `Array.Clear` 一次清掉整段区间，明确告诉读代码的人，这块内存不再引用任何对象。

## 埋一个 `_version`

每次结构性修改（`Add`、`RemoveAt`、`Clear`、索引器 `set`）就 `_version++`。现在没人读它。

第 14 章你会写一个枚举器，构造时记下当时的 `_version`，每次 `MoveNext` 前比对一次，不相等就抛 `InvalidOperationException`。

多这一行自增，「遍历时改集合」就不会悄无声息地算出诡异结果，而是当场报错。

## 和 `List<T>` 对照

打开 `System.Collections.Generic.List<T>` 的源码：

```csharp
// 近似摘录，省略接口实现与特化
private T[] _items;
private int _size;
private int _version;

public void Add(T item)
{
    if (_size == _items.Length)
    {
        EnsureCapacity(_size + 1);
    }
    _items[_size] = item;
    _size++;
    _version++;
}

public void RemoveAt(int index)
{
    _size--;
    if (index < _size)
    {
        Array.Copy(_items, index + 1, _items, index, _size - index);
    }
    _items[_size] = default(T);
    _version++;
}
```

字段还是那三个，名字只差一点（`_size` 对 `_count`）。`Add` 结构一模一样，`RemoveAt` 也用同一个 `Array.Copy`，只多了个 `if`，删最后一个元素时省掉一次搬移。

你刚才手写的东西，就是标准库。

标准库多出来的三处全在工程细节上：

- **边界处理**：区分 `ArgumentOutOfRangeException`（下标越界）和 `InvalidOperationException`（状态不对），消息里带参数名。
- **接口实现**：`IList<T>`、`ICollection<T>`、`IReadOnlyList<T>`、非泛型 `IList`。实现了这些，才能传给 `foreach`、数据绑定、序列化、LINQ。
- **特化**：`EnsureCapacity`、`Capacity` 的 setter、`InsertRange`、`BinarySearch`、`TrimExcess`。同一个骨架上多开几扇门。

你的 `MyList<T>` 现在只能自己用。等第 14 章给它加上 `IEnumerable<T>`，所有接受 `IEnumerable<T>` 的方法都能直接用它，包括 LINQ 的全部操作符。

::: pitfall 两个会咬人的地方
**第一个：`Capacity` 和 `Count` 是两回事。** 容量 32、元素 20 的列表，`list[20]` 到 `list[31]` 是预留区。索引器会拦住外部访问，只有在类内部直接碰 `_items` 才看得见它们。判断有没有第 21 个元素，永远用 `Count`。

**第二个：边遍历边删会漏元素。**

```csharp
class Program
{
    static void Main()
    {
        MyList<int> nums = new MyList<int>();
        nums.Add(1);
        nums.Add(2);
        nums.Add(4);
        nums.Add(6);

        for (int i = 0; i < nums.Count; i++)
        {
            if (nums[i] % 2 == 0)
            {
                nums.RemoveAt(i);
            }
        }

        for (int i = 0; i < nums.Count; i++)
        {
            Console.Write(nums[i] + " ");
        }
        Console.WriteLine();
    }
}
```

```text
1 4
```

`4` 被漏掉了。删掉 `2` 之后，后面的元素整体左移一格，`4` 从下标 2 跑到下标 1，而 `i` 已经加到 2 了，这一轮检查的是原来的 `6`。

标准解法是倒着遍历：`for (int i = nums.Count - 1; i >= 0; i--)`。倒着走时，被删元素后面下标更大的项都已经检查过了，左移不会漏掉任何元素。第 14 章的迭代器会靠 `_version` 把这类错误直接变成异常，阻止你静默漏数据。
:::

::: recap
集合的复杂度只有两件事：**扩容**和**搬移**。剩下的都是 API 包装。

`Add` 均摊 O(1)、最坏 O(n)，来自「翻倍 + 拷贝」；`RemoveAt` 是 O(n)，来自后续元素左移；`Contains` 是 O(n)，来自逐个比较相等。这三个数字决定你什么时候该用列表、什么时候该换字典。

手写完 `MyList<T>`，你就有了读标准库（BCL，.NET 基础类库）源码的资格。它们不神秘，只是把边界、异常、接口和性能特化做到了你懒得做的程度。
:::

## 练习

1. 给 `MyList<T>` 加 `Insert(int index, T item)`：先扩容，再从后往前搬，最后写进去。`index == _count` 时应该等价于 `Add`。
2. 把 `Grow()` 改成 1.5 倍（`_items.Length + _items.Length / 2`），跑 100 次 `Add`，记录 `Capacity` 的序列。和 2 倍比，多搬了多少次？
3. 给 `MyList<T>` 加 `Remove(T item)`，返回 `bool`。它该调用 `IndexOf` 还是自己遍历？找不到时，`_version` 该不该加一？
