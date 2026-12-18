FROM node:22-slim

# 中文字体：水印用；libheif：HEIC（iPhone 照片）解码
RUN apt-get update && apt-get install -y --no-install-recommends fonts-noto-cjk libheif-examples \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# NEXT_PUBLIC_* 在构建期固化：发布流水线经 build-args 注入正式域名（robots/sitemap 用）
ARG NEXT_PUBLIC_SITE_URL=http://localhost:3000
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

CMD ["npm", "start"]
