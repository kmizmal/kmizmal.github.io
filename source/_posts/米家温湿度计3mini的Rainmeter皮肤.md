---
title: 米家温湿度计 3 mini 的 Rainmeter 皮肤
Translate_title: mijia-thermometer-3-mini-rainmeter-skin
date: 2026-10-26 21:06:00
tags:
  - Rainmeter
  - 开源
  - Windows
  - 蓝牙
---

宿舍里放了一个米家温湿度计 3 mini。数据本身挺好，但只存在米家 App 里——想看一眼现在的温度，得先摸手机、开 App、等它同步。

后来发现电脑的蓝牙可以直接连它：设备一直在广播 BLE GATT，通知里就带着温度和湿度。于是有了这个 Rainmeter 皮肤，不要网关，也不经过云端。

![宿舍温湿度面板](https://cdn.jsdelivr.net/gh/kmizmal/DormTempPlugin@main/docs/preview.png)

<!-- more -->

## 长什么样

主面板 224 × 112，放在桌面角落显示当前温度、湿度、电池电压和舒适度，多余的东西一概不放。

历史数据是另外的独立皮肤，想要哪张就激活哪张：

- **汇总卡片**（今日 / 近 24 小时 / 近 7 天）：均温、最高、最低、平均湿度、样本数，悬停可看极值出现的时刻
- **曲线卡**（同样三个区间）：温度走左轴（蓝），湿度走右轴（绿），透明底加网格、折线、末端点，底部给出区间内的最低 / 最高

数字全部来自 SQLite 聚合，不是把历史采样塞进内存再算。

## 实现上比较在意的两点

**采集不在主线程。** 插件在 DLL 内起一个采集线程，扫描、连接、订阅、保活、重连都在那边跑；Rainmeter 的 `Update` 只读一份加锁快照。设备休眠时蓝牙往返要等超时，但这不会卡住任何一帧。

**曲线由插件画。** 区间采样分桶后直接渲染成 PNG，皮肤只负责贴图，不用在 `.ini` 里拼一堆历史数据点。

整个插件是一个 C++/WinRT 的 DLL，落盘用系统自带的 `winsqlite3.dll`，不需要 Python、.NET 或任何后台进程。数据只写本机 `%APPDATA%\Rainmeter\DormTemp\`，没有账号，没有上报。

## 一个必须知道的限制

传感器休眠时**不广播**。扫描不到设备时，先按一下它的侧键唤醒——这是设备本身的行为，插件绕不过去。

另外只出 x64 产物（当前 Rainmeter 是 64 位）；`winsqlite3.dll` 缺失时仍能显示实时数据，只是不再落盘。

## 安装

[Releases](https://github.com/kmizmal/DormTempPlugin/releases) 里的 `DormTempMonitor_<版本>.rmskin` 双击安装。仓库内有 189 项测试和完整构建脚本，附带的 `DormProbe.exe` 可以单独扫描设备、验证曲线渲染。

## 说明

非官方项目，与小米公司无关。插件只读设备对外提供的标准 BLE 特征，不刷固件、不向设备写入任何数据，数据不出本机。

产品形态和协议结论来自上游 [dorm-temp-monitor](https://github.com/cxzxx783/dorm-temp-monitor)（Python + pywebview + ECharts 的桌面版），这边换成了 Rainmeter 原生插件加 SQLite。

- 项目地址：https://github.com/kmizmal/DormTempPlugin
- 许可：GPL-3.0
