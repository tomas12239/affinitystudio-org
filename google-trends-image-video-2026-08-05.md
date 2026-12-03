# 图片/视频开源项目 Google Trends 核对

- 时间：2026-07-29 至 2026-08-05（Google Trends 过去 7 天）
- 地区：全球
- 搜索类型：Google 网页搜索
- 查询方式：精确短语；每个头部词单独与 `gpts` 比较
- 口径：下表是相对热度，不是绝对月搜索量。`相对 gpts` = 项目词 169 个小时点的平均热度 / 同页 `gpts` 平均热度。

## 头部词（已单独复核）

| 排名 | 项目词 | 相对 gpts | 近 7 天均值 | 峰值 | 非零小时 |
|---:|---|---:|---:|---:|---:|
| 1 | ComfyUI | 9.140 | 68.20 | 100 | 169/169 |
| 2 | Waifu2x | 0.805 | 43.92 | 100 | 169/169 |
| 3 | Qwen Image | 0.657 | 42.83 | 71 | 169/169 |
| 4 | ControlNet | 0.607 | 39.57 | 81 | 169/169 |
| 5 | Wan AI | 0.583 | 37.98 | 59 | 167/169 |
| 6 | Qwen Image Edit | 0.312 | 20.34 | 40 | 160/169 |
| 7 | FLUX Kontext | 0.227 | 14.79 | 40 | 136/169 |
| 8 | Hunyuan3D | 0.224 | 14.59 | 35 | 135/169 |
| 9 | HunyuanVideo | 0.157 | 10.24 | 30 | 104/169 |
| 10 | Real-ESRGAN | 0.133 | 8.66 | 39 | 89/169 |
| 11 | Depth Anything | 0.122 | 7.96 | 34 | 82/169 |
| 12 | LTX Video | 0.090 | 5.89 | 21 | 71/169 |
| 13 | Video2X | 0.088 | 5.70 | 25 | 69/169 |
| 14 | OpenMontage | 0.057 | 3.74 | 27 | 45/169 |
| 15 | SeedVR2 | 0.052 | 3.36 | 26 | 37/169 |
| 16 | LivePortrait | 0.048 | 3.13 | 24 | 38/169 |

## 第二梯队（批量筛查）

| 项目词 | 相对 gpts |
|---|---:|
| SadTalker | 0.035 |
| CogVideoX | 0.031 |
| MoneyPrinterTurbo | 0.028 |
| MuseTalk | 0.020 |
| Stable Video Diffusion | 0.016 |
| CatVTON | 0.016 |
| GFPGAN | 0.014 |

## 极低量或偶发量

Hallo AI、Deep Live Cam、Paper Banana、VACE AI、FramePack AI、ShortGPT、EchoMimic、TRELLIS AI、RealBasicVSR、Toonflow、QualityScaler、InstantMesh、DeepScientist、Open Sora、Paper2Any、Animate Anyone、AutoFigure、MagicAnimate、PaperBanana、FreePaperBanana、MimicMotion、AnyV2V、FlashVSR、SAM 2 AI。

这组大多只在 169 个小时点中出现 1–6 个非零点，不属于持续搜索需求。

## 近 7 天无可见量

Paper Banana AI、AutoFigure Edit、SciFig、Crafter AI、PaperBanana Pro、VideoReTalking、ProPainter、TokenFlow、Track Anything、Rerender A Video、EasyAnimate、VideoCrafter、Pixelle Video、IDM VTON、BasicVSR++、RVRT、EDVR。

## 结论

1. 最符合“开源品牌词 + 在线服务”打法的成熟词：Waifu2x、Real-ESRGAN、Video2X。
2. 当前模型生态流量更大的词：ComfyUI、Qwen Image、ControlNet、Wan AI、Qwen Image Edit、FLUX Kontext。
3. 视频方向中相对有量：Wan AI、HunyuanVideo、LTX Video；新项目里 OpenMontage、SeedVR2 已出现搜索，但仍不算大词。
4. PaperBanana 及其科学制图同类项目目前在 Google Trends 近 7 天几乎没有持续需求；GitHub/社媒热度不能直接等同于 Google 搜索需求。
