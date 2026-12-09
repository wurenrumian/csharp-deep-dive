---
title: 25. csproj、解决方案与 NuGet
---

# 25. csproj、解决方案与 NuGet

前面二十四章，你的代码都活在一个 `Program.cs` 里。`dotnet run` 一按，程序就跑起来了。

现在换个场景：同事把仓库 clone 下来，`dotnet build` 报错。问题出在工程文件里，有人加包漏写版本，有人把 `net8.0` 改成 `net6.0`，还有人把 `bin/` 提交进了 Git，合并时撞出一片二进制冲突。

语言层面已经过关，这一章看怎么把 `.cs` 文件变成能交付的产物。第一道关口是 `.csproj`。

## 问题

编译 C# 程序前，编译器要确定一串配置：目标框架、是否开可空检查、输出 exe 还是 dll。它还要知道同仓库引用了哪些项目、第三方库用哪个版本、产物放哪。

这些答案没有一条在 `.cs` 文件里。它们全部写在 `.csproj`。

最笨的形态是把所有东西显式列出来。2003 年的 csproj 长这样：

```xml
<Project ToolsVersion="4.0" DefaultTargets="Build">
  <ItemGroup>
    <Compile Include="Program.cs" />
    <Compile Include="Order.cs" />
    <Compile Include="OrderService.cs" />
    <Compile Include="Program.Helpers.cs" />
  </ItemGroup>
  <ItemGroup>
    <Reference Include="System" />
    <Reference Include="System.Core" />
  </ItemGroup>
</Project>
```

加一个文件，就要改一次工程文件。两个人同时加文件，就在同一个 `ItemGroup` 上冲突。删文件忘了删条目，编译时报一个跟文件无关的错。这根本是一张手抄清单，迟早会抄漏。

## Sdk 属性做了什么

现在的 csproj 短得可疑：

```xml
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <TargetFramework>net8.0</TargetFramework>
    <Nullable>enable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
    <TreatWarningsAsErrors>true</TreatWarningsAsErrors>
  </PropertyGroup>
</Project>
```

五行，没有一个 `.cs` 文件名。奥妙在 `Sdk` 属性里：它会在工程求值的开头和结尾，各导入一套 MSBuild 规则文件（props 和 targets）。这套规则直接管三件事：

**隐式的 `Compile` 项。** SDK 自动把 `**/*.cs` 加进编译列表，并排除 `bin/` 和 `obj/`。你新建一个文件，它自动进编译；删掉，自动出。工程文件不再需要跟着文件系统走。

**默认输出路径。** `bin/<Configuration>/<TargetFramework>/`，不用你指定。

**默认的程序集信息。** `AssemblyInfo.cs` 里的版本号、标题那些东西由 SDK 生成，写进 `obj/` 下的 `.g.cs` 文件。

代价是你看不见这些默认值。`dotnet build` 出问题时，去 `obj/` 目录翻生成文件，或跑 `dotnet msbuild -preprocess` 把导入后的完整 XML 摊平来看。

::: info Sdk 也能写成导入
`<Project Sdk="Microsoft.NET.Sdk">` 等价于在文件头尾各写一行 `<Import Project="Sdk.props" Sdk="Microsoft.NET.Sdk" />`。短写法只是省事，语义相同。
:::

## 四个开关的取舍

`TargetFramework` 决定你面向哪个 .NET 版本。写 `net8.0` 就只能用 .NET 8 及以前的 API；写 `net10.0` 就能用新 API，代价是运行时要求更高。

多目标是同一个项目编出多个版本，用复数属性：

```xml
<PropertyGroup>
  <TargetFrameworks>net8.0;netstandard2.0</TargetFrameworks>
</PropertyGroup>
```

只有一种情况还需要 `netstandard2.0`，就是你要发布的库必须被 .NET Framework 4.6.2 到 4.8 的项目引用。那批项目跑在老 CLR 上，不认识 `net8.0` 这个目标。写内部业务代码不需要它，写公共 NuGet 包才需要为老用户多编一份。

其余几个开关是团队约定，不是硬性要求。推荐配置如下：

| 开关 | 新项目 | 老项目怎么渐进 | 它在管什么 |
| --- | --- | --- | --- |
| `Nullable` | `enable` | 先给新文件加 `#nullable enable`，或按目录开 | 可空引用类型分析（第 24 章）。编译期警告，运行时不检查 |
| `ImplicitUsings` | `enable` | 可以不开，只在需要时补 `using` | 自动生成一组 `global using`，省掉 `using System;` 这类样板 |
| `TreatWarningsAsErrors` | `true` | 先用 `WarningsAsErrors` 只锁几个关键警告 | 警告变错误，CI 上拦得住 |
| `LangVersion` | 不写（跟 SDK 走） | 写死 `latest` 会随 SDK 漂移 | 语法版本，与运行时版本是两件事 |

`Nullable` 打开后，`string?` 和 `string` 才会被区分对待（详见[第 24 章](/guide/24-nullable)）。老项目迁移时这一步最痛，打开当天可能冒出几百条警告。别一次性全开：可以先按目录加 `#nullable enable`，或者先开 `Nullable` 再用 `<WarningsNotAsErrors>` 放行存量告警，只要求新代码干净。

`ImplicitUsings` 打开后，SDK 会生成一个文件塞进 `obj/`：

```csharp
// obj/Debug/net8.0/Orders.Cli.GlobalUsings.g.cs（自动生成，别改）
global using global::System;
global using global::System.Collections.Generic;
global using global::System.IO;
global using global::System.Linq;
global using global::System.Net.Http;
global using global::System.Threading;
global using global::System.Threading.Tasks;
```

它只省打字，你还是得知道 `Console` 在哪个命名空间。

`TreatWarningsAsErrors` 专治没人看警告的毛病。以下代码在只开 `Nullable` 时只是警告：

```csharp
string? name = Environment.GetEnvironmentVariable("USERNAME");
Console.WriteLine(name.Length);
```

打开 `TreatWarningsAsErrors` 之后，构建直接失败：

```text
Program.cs(4,19): error CS8602: 解引用可能出现空引用。
```

`error` 级别能把 CI 拦下来，`warning` 级别拦不住。没人修的警告列表，等于没有警告。

## obj 与 bin

这两个目录天天见到，但很少有人分清。

```
obj/
  project.assets.json                  # NuGet 的解析结果，编译的输入
  project.nuget.cache
  Debug/net8.0/
    Orders.Cli.GlobalUsings.g.cs       # 生成的源码
    Orders.Cli.AssemblyInfo.cs
    Orders.Cli.dll                     # 编译中间产物
    ref/Orders.Cli.dll                 # 引用程序集，只有元数据
bin/
  Debug/net8.0/
    Orders.Cli.dll                     # 最终产物
    Orders.Cli.exe                     # apphost
    Microsoft.Extensions.*.dll         # 拷过来的依赖
```

**`obj/` 放编译中间产物，`bin/` 放最终输出。** 构建结果和预期对不上时，先翻 `obj/project.assets.json`，里面记着这次实际用了哪些包、什么版本、从哪个源来，别靠猜。

两个目录都不该进 Git。它们的每一字节都能由源码和包源重建出来。一旦提交，每次合并都会撞上二进制冲突，仓库体积暴涨，本地和 CI 的构建结果还会互相打架。

## 四层目录树

单个项目只编出一个 dll，真实系统会按职责切片，每个切片一个项目：

```text
Orders.sln
src/
  Orders.Domain/            # 实体、值对象、领域规则。零引用
  Orders.Application/       # 用例、端口接口。引用 Domain
  Orders.Infrastructure/    # 仓储实现、CSV 解析。引用 Application
  Orders.Cli/               # 组合根、参数解析、DI 装配。引用三个
tests/
  Orders.Tests/             # 引用 Application 和 Domain，不引用 Infrastructure
```

依赖方向只有一个，朝内：

```text
Cli ──> Infrastructure ──> Application ──> Domain
 │                                            ^
 └──────────────> Application ────────────────┘
```

`Orders.Domain` 的 csproj 里只有一个 `PropertyGroup`，没有任何 `ItemGroup`。这由机器把关，不靠自觉：Domain 根本没引用 Infrastructure 程序集，里面写了 `using Orders.Infrastructure;` 会直接编不过。

试着打破它。给 Domain 加一条指向 Infrastructure 的项目引用，构建立刻失败：

```text
error MSB4006: 涉及目标"_GenerateRestoreProjectPathWalk"的目标依赖项关系图中存在循环依赖项。
```

因为 Infrastructure 已经引用了 Domain，反向再加上去就是一个环。只要项目边界切对，编译器会替你把这条规矩守死。

两种引用，别搞混：

| | `<ProjectReference>` | `<PackageReference>` |
| --- | --- | --- |
| 引的是什么 | 同仓库的另一个项目 | 包源上的二进制包 |
| 编译行为 | 一起编，改源码立刻生效 | 下载固定版本，源码不在手里 |
| 版本 | 无版本概念，跟仓库走 | 必须声明或继承版本 |
| 典型用途 | 分层 | 第三方库 |

```xml
<ItemGroup>
  <ProjectReference Include="..\Orders.Domain\Orders.Domain.csproj" />
  <PackageReference Include="Microsoft.Extensions.Logging.Abstractions" Version="8.0.2" />
</ItemGroup>
```

## NuGet：版本是一场博弈

版本号写法带区间语义：

| 写法 | 含义 |
| --- | --- |
| `1.2.3` | 至少 1.2.3，没有上限 |
| `[1.0,2.0)` | 至少 1.0，小于 2.0 |
| `[1.2.3]` | 精确等于 1.2.3 |
| `[1.0,)` | 至少 1.0，无上限 |

方括号表示包含边界，圆括号表示不包含。日常写 `1.2.3` 就够了，意思是「1.2.3 或更高」，最终装哪个由所有约束的交集决定。

传递依赖是坑的来源。你只引用了一个包，构建时磁盘上多了六个。看看实际解析结果：

```bash
dotnet list src/Orders.Cli package --include-transitive
```

```text
顶级包                                                     已请求   已解决
> Microsoft.Extensions.Configuration                      8.0.0    8.0.0
> Microsoft.Extensions.DependencyInjection                8.0.1    8.0.1
> Microsoft.Extensions.Logging                            8.0.1    8.0.1

可传递的包                                                 已解决
> Microsoft.Extensions.DependencyInjection.Abstractions   8.0.2
> Microsoft.Extensions.Logging.Abstractions               8.0.2
> Microsoft.Extensions.Primitives                         8.0.0
```

上面输出里，`DependencyInjection` 直接请求的是 `8.0.1`，可传递进来的 `DependencyInjection.Abstractions` 却是 `8.0.2`。

因为 `Logging.Abstractions` 8.0.2 自己要求 `DependencyInjection.Abstractions` 8.0.2。NuGet 的规则是**取满足所有约束的最低版本**（跟 npm 的默认行为相反）：两个要求分别是 8.0.1 和 8.0.2，交集里最低的就是 8.0.2。

这条规则让解析结果可预测，但不等于安全。真正容易出事的是「直接引用」和「传递引用」打架：

| 场景 | 结果 |
| --- | --- |
| 直接引用要 13.0，传递依赖要 12.0 | 正常，解析 13.0 |
| 直接引用要 12.0，传递依赖要 13.0 | NU1605 降级错误，构建失败 |

第二行是 NuGet 的保护，防止你悄悄把传递依赖降级。如果加 `NoWarn` 强行压掉这个报错，NuGet 会按直接引用解析出 12.0。结果针对 13.0 编译的第三方库，运行时拿到的却是 12.0 程序集。它一调 13.0 新增的方法就会抛运行时异常，调用栈里还指不到你的代码。

两个工具用来管住版本。

**中央包管理**，把版本从各个 csproj 收到一个文件里：

```xml
<!-- Directory.Packages.props，放在解决方案根目录 -->
<Project>
  <PropertyGroup>
    <ManagePackageVersionsCentrally>true</ManagePackageVersionsCentrally>
  </PropertyGroup>
  <ItemGroup>
    <PackageVersion Include="Microsoft.Extensions.Logging.Abstractions" Version="8.0.2" />
  </ItemGroup>
</Project>
```

各项目的引用变成不带版本的形状：

```xml
<PackageReference Include="Microsoft.Extensions.Logging.Abstractions" />
```

此时谁再在 `PackageReference` 上写 `Version`，构建报错：

```text
error NU1008: 以下 PackageReference 项无法定义版本的值: Microsoft.Extensions.Logging.Abstractions。
使用中央包管理的项目必须在 PackageVersion 项上定义版本值。
```

一个版本只写一处，二十个项目不会漂移。

**锁文件**，把「这次解析出来的精确版本」记下来：

```xml
<PropertyGroup>
  <RestorePackagesWithLockFile>true</RestorePackagesWithLockFile>
</PropertyGroup>
```

第一次还原后生成 `packages.lock.json`：

```json
{
  "version": 2,
  "dependencies": {
    "net8.0": {
      "Microsoft.Extensions.Logging.Abstractions": {
        "type": "Direct",
        "requested": "[8.0.2, )",
        "resolved": "8.0.2",
        "contentHash": "nroMDjS7hNBPtkZqVBbSiQaQjWRDxITI8Y7XnDs97rqG3EbzVTNLZQf7bIeUJcaHOV8bca47s1Uxq94+2oGdxA=="
      }
    }
  }
}
```

CI 上跑 `dotnet restore --locked-mode`，锁文件和声明的版本对不上就直接失败，绝不悄悄装别的版本。锁文件的目的，是让每一次版本变动都必须经过一次显式提交，留痕可查。

## publish 之后是什么

```bash
dotnet publish src/Orders.Cli -c Release -r win-x64 --self-contained false
```

产物落在 `bin/Release/net8.0/win-x64/publish/`：

```text
appsettings.json                                    151
Microsoft.Extensions.Configuration.dll           43800
Microsoft.Extensions.DependencyInjection.dll     92952
Microsoft.Extensions.Logging.Console.dll         71464
Orders.Application.dll                            9728
Orders.Cli.deps.json                             17757
Orders.Cli.dll                                   11776
Orders.Cli.exe                                  151552
Orders.Cli.runtimeconfig.json                      340
Orders.Domain.dll                                10752
Orders.Infrastructure.dll                         7680
```

输出分成三类：你自己的 dll、第三方依赖 dll，以及启动与描述文件（`deps.json` 记依赖清单，`runtimeconfig.json` 指定运行时，`.exe` 是启动器）。

`--self-contained false` 意味着目标机器要先装 .NET 8 运行时。改成 `true` 会把这个运行时一起塞进去，目录从几 MB 涨到六七十 MB，换来「拷过去就能跑」。交付到客户机器上、又不想管运行时安装，才选后者。

## 坑

::: pitfall 三个会咬人的习惯

**把 `bin/` 和 `obj/` 提交进 Git。** 症状是每次合并都冲突，且冲突的是二进制。`.gitignore` 里加两行就行：

```text
bin/
obj/
```

**同一个包在不同项目里版本不一致。** 项目 A 用 `Newtonsoft.Json` 12.0.3，项目 B 用 13.0.3，最后 Cli 引用了两者。运行时加载的是 13.0.3，而 A 里调用的某个方法签名变了。这种错编译期拦不住，运行时才炸出一句 `MissingMethodException: Method not found`，调用栈里还指不到你的代码。中央包管理就是为这个存在的。

**以为改 csproj 不影响代码。** 关掉 `Nullable` 会让一批警告消失，但 `string?` 的语义同时消失；打开 `TreatWarningsAsErrors` 会让别人的分支突然红。csproj 的改动影响所有引用它的项目，做代码评审时得和改代码一样盯紧。
:::

## 收束

一个 `.csproj` 定义了什么条件下、把哪些输入编成什么输出。`Sdk` 让文件清单自动跟随磁盘，`TargetFramework` 决定 API 面，`Nullable` 与 `TreatWarningsAsErrors` 决定编译期能拦住多少错误，`PackageReference` 决定运行时手里有哪些二进制。

这套工程文件除了编出可执行程序，还把架构边界交给了机器检查。分层靠 csproj 里的 `ProjectReference` 约束，不靠 PPT 上的箭头。一旦依赖方向画反，构建当场变红，不用等到三个月后在生产日志里看见 Domain 在发 HTTP 请求。

::: recap

- `Sdk` 属性导入一整套默认规则：隐式 glob 编译、默认输出路径、自动生成的程序集信息。旧式 csproj 要手抄文件清单，SDK 风格靠 glob。
- `Nullable`、`ImplicitUsings`、`TreatWarningsAsErrors` 是团队约定；新项目全开，老项目按目录或按项目渐进。
- `obj/` 是中间状态（`project.assets.json` 在这里），`bin/` 是输出，两者都不进 Git。
- 依赖方向靠 `ProjectReference` 固化。Domain 不引用任何东西，这个事实由 csproj 保证，不靠自觉。
- NuGet 取满足所有约束的最低版本，直接引用优先；降级会被 NU1605 拦住。中央包管理让版本只写一处，锁文件让版本变化必须经过提交。
- csproj 是构建契约，不是配置文件。
:::

## 练习

1. 建一个 `netstandard2.0` 类库，引用一个 `net8.0` 的库，看看报什么错。想清楚为什么方向反了就不行。
2. 在你的项目里打开 `TreatWarningsAsErrors`，数一下有多少条警告。挑出三条真的会出事的，把其余的关掉（`<NoWarn>` 或 `WarningsNotAsErrors`）。
3. 把 `bin/` 和 `obj/` 加进 `.gitignore`，然后执行 `git rm -r --cached bin obj`，观察仓库体积变化。
4. 用 `dotnet list package --include-transitive` 找出你项目里被两个包分别要求的同一个依赖，看它最终解析成哪个版本。
