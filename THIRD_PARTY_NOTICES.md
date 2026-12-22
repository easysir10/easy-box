# 第三方组件说明

EasyBox 自身以 AGPL-3.0-only 发布，但项目依赖的软件包、系统程序、字体和模型仍分别适用其上游许可证。本文件列出主要组件，不能替代各组件的完整许可证文本。重新分发源码或 Docker 镜像前，请从实际锁定的版本和系统发行版取得对应许可证与源码。

## npm 直接依赖

| 组件 | 许可证 |
| --- | --- |
| Next.js、React、React DOM、mysql2、nodemailer、pdf-lib、docx、JSZip | MIT 或兼容的双许可证 |
| sharp、pdfjs-dist、onnxruntime-node、TypeScript | Apache-2.0 或相应兼容许可证 |
| tesseract.js | Apache-2.0 |
| ffmpeg-static | GPL-3.0-or-later |
| Tailwind CSS 及 PostCSS 插件 | MIT |

`package-lock.json` 锁定了完整依赖树，各包的 `node_modules/<package>/LICENSE*` 和 `package.json` 为具体版本信息依据。

## 系统程序和本地模型

| 组件 | 用途 | 上游许可证或注意事项 |
| --- | --- | --- |
| FFmpeg | 音视频压缩、转码、抽帧和字幕烧录 | `ffmpeg-static` 包声明 GPL-3.0-or-later；Docker Debian 发行版 FFmpeg 的编译选项和许可证需按实际镜像核对 |
| Ghostscript | PDF 压缩、渲染 | AGPL-3.0；无法遵守其许可证时应使用上游商业许可或移除相应功能 |
| LibreOffice | Office 文档转 PDF | 主要适用 MPL-2.0、LGPL 等自由软件许可证，按 Docker 镜像中的实际版本核对 |
| whisper.cpp | 本地语音识别 | MIT |
| Tesseract OCR 及 tessdata_fast 语言包 | OCR | Apache-2.0 |
| U²-Net / rembg 发布的 `u2net.onnx` | 抠图和证件照主体识别 | 上游 U²-Net 项目为 Apache-2.0；下载来源为 `danielgatis/rembg` releases，再分发前请核对上游模型说明 |
| ggml-small Whisper 权重 | 本地字幕识别 | OpenAI Whisper 权重采用 MIT，whisper.cpp 转换格式从 `ggerganov/whisper.cpp` 模型仓库获取 |
| Noto CJK 字体 | PDF、水印和中文显示 | SIL Open Font License 1.1，具体字体见系统发行包 |

模型下载地址和固定版本由 `scripts/download-models.mjs` 管理。模型文件体积较大，不直接提交到源码仓库。

## 分发注意事项

- 不要假设项目根目录的 AGPL `LICENSE` 会替代 FFmpeg、Ghostscript、字体或其他组件的许可证。
- 修改并运行 AGPL 网络程序时，应遵守 AGPL 第 13 条，向网络用户提供对应源码。
- 分发包含第三方二进制或模型的镜像时，应保留相关版权声明、许可证和上游要求的源码获取方式。
- 删除或替换某个系统组件时，也应同步更新本说明和对应功能说明。
