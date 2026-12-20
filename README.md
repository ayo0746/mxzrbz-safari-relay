# mxzrbz Safari Relay — Render 免费部署包

这个目录可以直接推到 GitHub，然后用 Render 的免费 Web Service 运行。

## 目录内容

| 文件 | 作用 |
|---|---|
| `mxz_relay.mjs` | 中继服务本体。无第三方依赖，监听 `process.env.PORT`，包含 `/healthz` |
| `package.json` | `npm start` 启动入口，Node >= 18 |
| `render.yaml` | Render Blueprint 配置：免费 plan、Node runtime、健康检查、`RELAY_KEY` |
| `.gitignore` | 忽略日志和本地文件 |

## 一、上传到 GitHub

1. 在 GitHub 新建一个仓库，例如 `mxzrbz-render`。
2. 把这个目录里的 `mxz_relay.mjs`、`package.json`、`render.yaml`、`README.md`、`.gitignore` 全部上传到仓库根目录。
3. 确认仓库根目录能直接看到 `render.yaml` 和 `package.json`。

## 二、在 Render 创建服务

### 方式 A：Blueprint（推荐）

1. 登录 <https://dashboard.render.com/>。
2. 点 **New + → Blueprint**。
3. 连接刚才的 GitHub 仓库。
4. Render 会读取 `render.yaml`，服务名默认 `mxzrbz-safari-relay`，Plan 为 `free`。
5. 在环境变量提示里填一个自己生成的 `RELAY_KEY`，例如 32 位随机字符串。
6. 点 **Apply / Deploy**。

### 方式 B：手动创建 Web Service

1. 点 **New + → Web Service**，连接仓库。
2. 配置：
   - Runtime：`Node`
   - Region：`Singapore`（没有就选默认）
   - Build Command：`npm install --omit=dev`
   - Start Command：`npm start`
   - Health Check Path：`/healthz`
   - Instance Type：`Free`
3. 在 Environment 里添加：
   - `NODE_ENV=production`
   - `RELAY_KEY=<你自己的随机密钥>`（可选；不填则任何拿到地址的人都能用）
4. 点 **Create Web Service**。

## 三、访问

部署状态变成 **Live** 后，Render 会给一个地址，例如：

```text
https://mxzrbz-safari-relay.onrender.com
```

带访问密钥的完整入口：

```text
https://mxzrbz-safari-relay.onrender.com/videoList?uid=1&key=<你的RELAY_KEY>
```

第一次带 `key` 打开后，中继会写入一个一年有效的 HttpOnly Cookie，后续页面、封面、HLS 清单、密钥和分片都自动带 Cookie，不需要再拼 `key`。

如果没设置 `RELAY_KEY`，直接打开：

```text
https://mxzrbz-safari-relay.onrender.com/videoList?uid=1
```

Render 免费实例休眠后首次访问需要约 1 分钟唤醒；如果出现 Render 的启动页，等它完成即可。

## 四、本地验证

```powershell
cd C:\Users\Administrator\Desktop\ai\mxzrbz_render
$env:PORT='10000'
$env:RELAY_KEY='testkey'
node mxz_relay.mjs
```

验证：

```powershell
curl.exe http://127.0.0.1:10000/healthz
# {"ok":true}

curl.exe -I "http://127.0.0.1:10000/videoList?uid=1&key=testkey"
# 302 -> /videoList?uid=1，Set-Cookie: mxz_relay_key=testkey; ...

curl.exe -b "mxz_relay_key=testkey" "http://127.0.0.1:10000/rest_get?processorId=1008&jobDispatchId=31&actionId=17&newData=%7B%22userUid%22%3A%221%22%2C%22scene%22%3A%22home%22%2C%22page%22%3A1%2C%22size%22%3A10%2C%22exposedVideoIds%22%3A%5B%5D%7D&uid=1&userUid=1"
```

## 五、Render 免费层限制

- 750 免费实例小时/月。
- 15 分钟没有入站流量会休眠，约 1 分钟冷启动。
- 免费实例没有持久磁盘，但本中继不使用本地文件。
- 出站带宽按 Render 免费工作区月度额度计算，用完且没绑卡会暂停免费服务。
- 免费实例可能重启，服务地址通常保持不变。
- 如果 Render 因流量或内容条款暂停服务，需要更换平台或升级套餐。
