# 动作库素材：本地缓存与部署

动作库 1324 条动作的图示和 GIF 来自开源数据集 [hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset)。
**运行期不再访问 jsDelivr**，素材全部走本机 / 本服务器的静态文件。

## 放在哪

```
public/media/
  images/   1324 个 JPG（180×180，共 8.5 MB）——动作库卡片缩略图
  videos/   1324 个 GIF（共 122.8 MB）——动作详情页的循环演示
public/data/exercises.json   1324 条动作，image / gif 字段都是 /media/... 本地路径
```

`public/` 是 Vite 的静态目录，构建时原样复制到 `dist/`，所以线上就是：

```
https://<你的域名>/media/images/0001-2gPfomN.jpg
https://<你的域名>/media/videos/0001-2gPfomN.gif
```

## 为什么不进 git

- 131 MB 的第三方素材，进仓库会把 clone 拖慢，也不方便按许可单独处理
- 授权：**数据 MIT，素材 © Gym visual**（需署名、只允许 180×180 使用）
- `.gitignore` 里已忽略 `public/media/` 和临时检出目录 `.media-src/`

## 怎么生成 / 补齐

```bash
cd design/velafit-app-live-app
pnpm fetch:media          # = node scripts/fetch-exercise-media.mjs
```

脚本做的事：稀疏检出数据集（`git clone --depth 1 --filter=blob:none --sparse`，只拉 `images/` 与 `videos/`）
→ 拷进 `public/media/` → 把 `public/data/exercises.json` 里的外链改成本地路径 → 删掉临时检出目录。

网络受限拉不到时，也可以自己从任意镜像把两个目录（文件名不变）放到 `public/media/images` 与 `public/media/videos`，
再手工把 JSON 里的 `image` / `gif` 换成 `/media/...`。

## 部署

1. `pnpm build` —— `dist/` 里会带上 `dist/media/`（131 MB）和 `dist/data/exercises.json`
2. 把 `dist/` 整个放到服务器静态目录（Nginx / OSS / CDN 源站都行）
3. **不要**在服务器上跑 `fetch:media` 再上传两次；本地跑一次，把 `dist/` 或 `public/media/` 一起上传即可

Nginx 参考（GIF 一年不变，可以长缓存）：

```nginx
location /media/ {
  root /var/www/velafit/dist;
  add_header Cache-Control "public, max-age=31536000, immutable";
  access_log off;
}
location /data/exercises.json {
  root /var/www/velafit/dist;
  gzip on;
  add_header Cache-Control "public, max-age=3600";
}
```

素材体积说明：首屏动作库一次渲染 24 条 × 约 6 KB ≈ 150 KB（都是懒加载 `loading="lazy"`）；
详情页的 GIF 平均 93 KB，进入详情才加载。

## 换源 / 换库

要换动作库：改 `scripts/build-exercises.mjs` 的数据源和字段映射，再跑
`node scripts/build-exercises.mjs` 与 `node scripts/fetch-exercise-media.mjs`，两处路径都按 `/media/<kind>/<file>` 约定写即可。
