FROM node:24
RUN apt-get update \
 && apt-get install -y --no-install-recommends fonts-noto-cjk poppler-utils img2pdf \
 && npx -y playwright@1 install-deps chromium \
 && rm -rf /var/lib/apt/lists/*