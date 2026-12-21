FROM node:22-slim

# 中文字体：水印用；libheif：HEIC（iPhone 照片）解码；libreoffice：Office 转 PDF
RUN apt-get update && apt-get install -y --no-install-recommends fonts-noto-cjk libheif-examples libreoffice \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package*.json ./
# postinstall 会跑 copy-pdf-worker.mjs，必须在 npm ci 之前放进镜像
COPY scripts/copy-pdf-worker.mjs ./scripts/
RUN npm ci
COPY . .
# AI 工具模型（证件照/抠图 u2net + OCR 语言包）：构建机无外网时可删掉此行，
# 改为运行时挂载 models/ 卷，对应工具会在运行时提示模型未就绪
RUN node scripts/download-models.mjs || echo "warn: 模型下载失败，AI 工具将提示未就绪"
# NEXT_PUBLIC_* 在构建期固化：发布流水线经 build-args 注入正式域名（robots/sitemap 用）
ARG NEXT_PUBLIC_SITE_URL=http://localhost:3000
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

CMD ["npm", "start"]
