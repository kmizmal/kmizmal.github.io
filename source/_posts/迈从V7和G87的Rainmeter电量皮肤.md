---
title: 迈从 V7 / G87 的 Rainmeter 电量皮肤
Translate_title: mchose-v7-g87-rainmeter-battery-skin
date: 2026-10-26 20:58:00
tags:
  - Rainmeter
  - 开源
  - Windows
  - C#
---

无线鼠标和键盘的电量，大概是桌面上最不透明的一项数据：要么靠机身上的指示灯猜，要么专门开一个厂商驱动看一眼。我用的迈从 V7 和 G87 属于后者，于是给它们各写了一张 Rainmeter 卡片，常驻在桌面角落。

![MCHOSE V7 电量卡片](https://cdn.jsdelivr.net/gh/kmizmal/mchose-battery@main/preview.png)

<!-- more -->

## 能看到什么

两块 264 × 138 的小卡片，一张管鼠标，一张管键盘：

- 剩余电量百分比，低于 20% 转橙、低于 8% 转红
- 充电中 / 放电中
- 当前连接方式：2.4G 无线、有线、蓝牙
- 最后更新时间。掉线时数字转灰但保留上次读数，不会突然变成 `--`

左键点一下立即重新采集，中键循环切换官方产品图配色（鼠标白 / 黑 / 红 / 粉，键盘白 / 黑 / 青 / 粉）。

## 为什么不是「再套一层脚本」

不少同类方案是 Python 脚本加 hidapi，定时把结果写进一个 txt 让皮肤去读。这个项目把采集直接做进了 Rainmeter 插件的原生入口：一个 .NET Framework 4.8 的 C# DLL，加载后由 `Update` 触发采集，读到的快照放在锁里共享给所有 measure。

所以没有 Python 环境、没有第三方依赖、没有中间状态文件——只有皮肤和一个插件 DLL。

三种连接方式的判定不是靠猜，是照着官方网页驱动的逻辑复刻的：

| 设备档位 | 数据来源 |
| --- | --- |
| V7 · 2.4G | 鼠标本体 64 字节厂商帧（`0x4D` / `0x0900`） |
| V7 · 有线 | 接收器 `0x402A`；回帧是错误码时立刻换接口，不会误判成 0% |
| V7 · 蓝牙 | 没有厂商通道，改读 BLE GATT Battery Service |
| G87 · 2.4G / 蓝牙 | 20 字节 `0x13` 通道，靠 VID 区分显示 |
| G87 · 有线 | 520 字节 Feature `0x06` |

通道判据用的是接口的报告长度，不是 `usagePage` 这类容易变的标签，所以插拔线、拨档切换都不需要改任何设置。

## 安装

从 [Releases](https://github.com/kmizmal/mchose-battery/releases) 下载 `MCHOSE_Battery_1.1.rmskin`，双击安装，皮肤和插件一起装好。只支持 64 位 Rainmeter。

仓库里另外带了 175 项协议与状态机测试，以及一个 HID 探测工具（枚举接口、抓帧、端到端验证），想自己改协议或适配别的设备可以拿它起步。

## 说明

第三方项目，与迈从官方没有任何关系。插件只通过公开的 HID / BLE 接口读取设备自己上报的电量和连接状态，不刷固件、不写入配置、不改变设备行为。

- 项目地址：https://github.com/kmizmal/mchose-battery
- 许可：GPL-3.0
