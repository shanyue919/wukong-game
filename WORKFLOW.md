# 测试驱动工作流（所有功能开发必须遵守）

## 流程

### 1. 动手前先说明计划
- 列出要改哪些文件
- 说明用什么方法验证

### 2. 编码后立即自测（全部通过才算完成）
- **语法检查**：`node --check` 所有改动的 JS 文件
- **冒烟测试**：`node test/smoke.js` 确保全部通过；**新增功能必须同步新增测试用例**
- **本地服务器**：`node server.js` 启动后访问 `http://127.0.0.1:8080/` 确认 200
- **截图自检**：无头 Edge 截图，手机 390×844 与桌面分辨率各一张，做像素分析

### 3. 发现问题循环
分析原因 → 修复 → 重跑测试，循环直到全部通过。

### 4. 不确定就搜索
遇到不确定的报错或 API 用法（Three.js 官方文档、浏览器兼容性等），
先联网搜索找到可靠资料再改，不要猜。

### 5. 小步提交
一个功能一个 git commit，方便出错回退。

### 6. 完成后汇报
- 改了哪些文件
- 测试通过数量
- 截图自检结果
- 哪些画面问题需要人工确认

## 常用命令

```powershell
cd "D:\shanyue\Documents\deepseek harness\wukong-game"

# 语法检查全部 JS
Get-ChildItem js\*.js | ForEach-Object { node --check $_.FullName }

# 冒烟测试
node test\smoke.js

# 本地服务器
node server.js

# 无头 Edge 截图（桌面 / 手机）
msedge --headless=new --disable-gpu --window-size=1280,720 --virtual-time-budget=8000 --screenshot=test\shot-desktop.png "file:///.../index.html?autostart=1"
msedge --headless=new --disable-gpu --window-size=390,844 --virtual-time-budget=8000 --screenshot=test\shot-mobile.png "file:///.../index.html?autostart=1&mobile=1"
```
