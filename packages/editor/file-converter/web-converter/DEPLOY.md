# Splat Studio 部署说明

`web-converter` 是纯静态站点，构建后直接部署 `dist/` 即可。

## 1. 构建

```powershell
cd D:\Project\CodeBuddy\sparkLOD
powershell.exe -ExecutionPolicy Bypass -File .\scripts\build-wasm-for-web.ps1

cd D:\Project\CodeBuddy\sparkLOD\web-converter
npm install
npm run build
```

产物目录：

```text
web-converter/dist/
```

## 2. Nginx

```nginx
server {
    listen 80;
    server_name your-domain.com;
    root /var/www/splat-studio/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location ~* \.(wasm)$ {
        add_header Content-Type application/wasm;
        add_header Cache-Control "public, max-age=31536000, immutable";
    }

    location ~* \.(js|css|png|jpg|svg|woff2)$ {
        add_header Cache-Control "public, max-age=31536000, immutable";
    }
}
```

## 3. Vercel / Netlify

- Build command: `npm run build`
- Publish directory: `dist`
- Root directory: `web-converter`

如果平台构建机没有 Rust/wasm-pack，建议本地先生成 `src/wasm/build-lod/pkg/` 并提交到部署源，或者在 CI 中先执行根目录的 `scripts/build-wasm-for-web.ps1` 等价脚本。

## 4. 注意事项

1. URL 输入受浏览器 CORS 限制，远程模型服务器必须允许跨域。
2. 所有转换在浏览器内执行，部署服务器只负责托管静态资源。
3. 大文件会占用浏览器内存；建议桌面端 Chrome/Edge 使用。
4. `.wasm` 必须以 `application/wasm` 返回，否则部分浏览器加载会变慢或失败。
