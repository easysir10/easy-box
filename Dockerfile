# whisper.cpp 编译阶段：视频转字幕的本地语音识别引擎（GGML_NATIVE=OFF 保证通用 CPU 可跑）
FROM node:22-slim AS whisper-build
RUN apt-get update && apt-get install -y --no-install-recommends build-essential cmake git ca-certificates \
    && rm -rf /var/lib/apt/lists/*
RUN git clone --depth 1 --branch v1.7.6 https://github.com/ggml-org/whisper.cpp /whisper \
    && cmake -S /whisper -B /whisper/build -DGGML_NATIVE=OFF -DBUILD_SHARED_LIBS=OFF -DCMAKE_BUILD_TYPE=Release \
    && cmake --build /whisper/build --target whisper-cli -j"$(nproc)"

FROM node:22-slim

# 中文字体：水印用；libheif：HEIC 解码；libreoffice：Office 转 PDF
# libgomp1：whisper-cli OpenMP；ffmpeg：npm ci --ignore-scripts 不会下载 ffmpeg-static 二进制，改用发行版
RUN apt-get update && apt-get install -y --no-install-recommends fonts-noto-cjk libheif-examples libreoffice libgomp1 ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package*.json ./
# postinstall 会跑 copy-pdf-worker.mjs，必须在 npm ci 之前放进镜像
COPY scripts/copy-pdf-worker.mjs ./scripts/
COPY scripts/download-models.mjs ./scripts/
# --ignore-scripts：onnxruntime-node 的 install 脚本仅下载用不到的 CUDA 附件，且在受限网络下会被 302 重定向打断；
# CPU 推理二进制已随 npm 包分发，跳过脚本不影响运行。自家的 pdf worker 复制手动补跑。
RUN npm ci --ignore-scripts && node scripts/copy-pdf-worker.mjs
# 模型下载放在 COPY . . 之前，避免改业务代码就让 650MB 模型层失效
RUN node scripts/download-models.mjs || echo "warn: 模型下载失败，AI 工具将提示未就绪"
RUN apt-get update && apt-get install -y --no-install-recommends ghostscript \
    && rm -rf /var/lib/apt/lists/*
COPY . .
# NEXT_PUBLIC_* 在构建期固化：发布流水线经 build-args 注入正式域名（robots/sitemap 用）
ARG NEXT_PUBLIC_SITE_URL=http://localhost:3000
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
RUN npm run build

COPY --from=whisper-build /whisper/build/bin/whisper-cli /app/bin/whisper-cli
ENV WHISPER_PATH=/app/bin/whisper-cli
ENV WHISPER_MODEL=/app/models/ggml-small.bin
ENV FFMPEG_PATH=/usr/bin/ffmpeg

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

CMD ["npm", "start"]
