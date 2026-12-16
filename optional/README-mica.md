# 可选额外功能：真 Mica 壳层补丁（Windows）

> **这是原生 DWM Mica 的独立补丁，不是插件运行依赖。** 当前皮肤设置里的「壁纸渲染 Mica」不需要本补丁：它把构建时的 Windows 壁纸快照画在不透明页面根，再让所有半透明层统一高斯模糊。本补丁只适合希望继续使用原生 DWM 窗口材质的用户。

## 为什么插件自己做不到

实测壳层（`lib/main.js` / `lib/system-proxy-*.js`，v2.0.24-next）：

- `windowMaterial(preferences, platform)`：非 darwin 恒返回 `"off"`；
- `applyWindowMaterial()`：material 为 off 时写不透明 `backgroundColor`（`#1b1b1c`/`#f9fafb`）；
- `parsePreferences()`：`windowsMaterial` 只允许 `["off"]`，且把 `"acrylic"/"mica"` 强制改回 `"off"`。

客户端插件碰不到主进程，所以必须改壳层。补丁改三处：

1. `windowMaterial()`：win32 返回 `preferences.windowsMaterial`；
2. `applyWindowMaterial()`：win32 调 `window.setBackgroundMaterial('mica'|'acrylic'|'none')`（material 非 off 时背景已透明）；
3. `parsePreferences()`：删除强制 off、把 `windowsMaterial` 选项扩为 `["off","mica","acrylic","transparent"]`。

## 应用步骤（用户自行操作，需重启）

**推荐：有源码 checkout 时**，对源码做同样三处修改后正常构建，最干净、可随升级维护。

**只有打包安装时**（改 `app.asar`，风险更高，先备份）：

1. 备份 `resources/app.asar`（及 `app.asar.unpacked` 不动）。
2. 解包：`npx @electron/asar extract resources/app.asar ./app-extracted`。
3. 打补丁：`node optional/apply-mica-patch.mjs ./app-extracted/lib`（脚本对每处替换要求**恰好匹配一次**，否则中止不写；自动留 `.bak`）。
4. 回包：`npx @electron/asar pack ./app-extracted resources/app.asar`（注意保留 unpacked 配置；若安装含 `app.asar.unpacked`，回包需带 `--unpack-dir` 与原一致，否则原生模块失效）。
5. 在 `desktop-preferences.json` 设 `"windowsMaterial": "mica"`。
6. 重启 DSH；在皮肤设置页开启「真 Mica 基底」。

## 撤销

- `node optional/apply-mica-patch.mjs <lib-dir> --revert`（从 `.bak` 恢复）；或直接用备份的 `app.asar` 覆盖回去。
- `desktop-preferences.json` 改回 `"windowsMaterial": "off"`；皮肤设置关掉「真 Mica 基底」。重启。

## 代价与风险（务必知悉）

- **影响全局**：作用于该安装的所有窗口/会话，不只皮肤；插件无法随包分发此补丁，属 fork/手动补丁。
- **升级即失效/冲突**：DSH 更新会覆盖 `app.asar`，需重打；打包产物手改违反「生成物不手改」惯例，故仅作可选额外功能。
- **视觉需重调重验**：透明化后标题栏/`titleBarOverlay`、弹层、浅色对比可能需再调；须按控制变量前后截图重新取证（浅/深、切主题、关透明度）。
- **兼容/性能**：省电、远程桌面等状态 DWM 会禁 Mica，仍需回退；透明 + 多层 `backdrop-filter` 可能抬高 GPU 开销。
- **Acrylic 模糊不变**：无论打不打补丁，`backdrop-filter` 只模糊页面内容；补丁只解决「窗口基底采样壁纸」。

## 已验证 / 未验证

- 已验证：补丁脚本在**副本**上 apply→revert 全链路（替换恰好一次、`.bak` 生成与清除、fail-closed）；候选重建会校验全部 4 个 marker、重算替换条目 integrity、逐字节比较未补丁 packed 条目，并保留全部 unpacked 标记。`node --test tests/` 104 项通过；默认 off 不改变现有渲染。
- **未验证**：未对运行中的 `app.asar` 应用（避免弄挂当前宿主）；外部 `app.asar.unpacked` 实体未逐个校验；真 Mica 实机壁纸采样观感待用户应用后取证。
## 一键安装（已准备好补丁包时）

插件仓库里提供生成脚本，候选包 `app.asar.new` 放在 DSH 安装目录的 `resources/` 下（与 `app.asar` 同级），并配有一键安装/撤销脚本。**不要删除同目录（`optional/`）下的 `install-mica-patch.ps1` 和 `check-dsh-closed.ps1`，`.cmd` 需要它们。**

> 候选包与哈希是**按当前 DSH 版本**生成的：DSH 每次更新都会换掉 `app.asar`，必须重新 extract → apply → repack 生成候选，并把 `install-mica-patch.ps1` 的 `ExpectedCandidateHash`（及 `mica-patch-core.mjs` 的 `CANDIDATE_SHA256`）改成新哈希，否则安装器会拒绝。当前候选 SHA256 为 `0A00FE11…BBBA4DE9`（380,672,697 B，由 2.0.28-next 生成）。

1. **完全退出 DSH**（应用 → 退出；Windows 在运行时锁着 `app.asar`，无法替换）。
2. 双击 `optional/install-mica-patch.cmd`。脚本会：
   - 只检查 DSH 主进程和 Host；crashpad、renderer 等子进程残留不会误报；
   - 校验候选包 SHA256，避免装入残缺或来路不明的文件；
   - 尝试独占打开 `app.asar`，拿不到锁就停止且不改文件；
   - 先备份并校验原文件哈希，再通过同目录临时文件替换，安装后再次校验哈希；
   - 自动启动 DSH，并停留在结果页面直到按键。
3. 打开 **设置 → WinUI 3 Refresh → 真 Mica 基底**。
4. 撤销：运行 `install-mica-patch.cmd revert`。它按修改时间选择最新 `app.asar.bak-mica-*` 备份，同样先校验再替换。

### 校验发布者签名（装了 minisign 才校验）

候选包是可执行代码。release 会附带 `app.asar.new.sha256`、其 minisign 签名 `app.asar.new.sha256.minisig` 和公钥 `minisign.pub`。核对公钥指纹后可以这样装：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File optional\install-mica-patch.ps1 `
  -ChecksumFile app.asar.new.sha256 -SignatureFile app.asar.new.sha256.minisig -PublicKeyFile minisign.pub
```

- 本机**装了 minisign**：先验签，通过后使用校验文件里的哈希；验签失败、或该哈希与脚本内固定值不一致时拒绝安装，不改动任何文件。
- 本机**没装 minisign**：跳过验签并提示一句，按脚本内固定哈希校验（安装照常）。
- 不给这三个参数：同没装的情况。

如果仍提示 `DSH main/Host process is still running`，脚本会列出真正的 PID；那表示主窗口/Host 没有完全退出，不是 crashpad 残留。可在任务管理器中核对该 PID，或从「应用 → 退出并重启」完整退出后再运行。

补丁包由 `optional/patch-live-asar.mjs` 生成：它只替换 `lib/main.js` 与 `lib/system-proxy-*.js` 两个条目，其余条目按原字节搬运、`unpacked` 标记原样保留，因此不会像「整包解压再打包」那样破坏原生模块。