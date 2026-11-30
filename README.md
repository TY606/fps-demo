# STRIKE PROTOCOL · 浏览器 FPS Demo（PBR 重制版）

基于 Three.js r128 的第一人称射击原型：**真骨骼动画人物 + HDRI 环境光照 + 程序化硬表面枪械 + Bloom 后期**，无需安装、无需打包，纯静态网页运行。面向游戏策划 / AI 游戏方向的求职作品演示。

## 一、运行方式（重要）

> ⚠️ 人物模型（GLB）与 HDRI 通过 fetch 加载，**直接双击 `index.html` 会被浏览器跨域策略拦截，人物会退化为胶囊体**。请用本地 HTTP 服务打开。

```bash
cd fps-demo
python3 -m http.server 8080
# 浏览器访问 http://localhost:8080
```

或部署到任意静态托管（GitHub Pages / Vercel / Netlify）即可获得完整画质。

桌面端 Chrome / Edge 体验最佳；进入战场后浏览器锁定鼠标，`Esc` 释放。

## 二、操作

| 按键 | 功能 | 按键 | 功能 |
| --- | --- | --- | --- |
| `WASD` | 移动 | `左键` | 射击 |
| `鼠标` | 视角 | `右键` | 机瞄（ADS） |
| `Shift` | 冲刺 | `R` | 换弹 |
| `空格` | 跳跃 | `1 2 3 / 滚轮` | 切换武器 |
| `C` | 蹲下（视高 1.7→1.0，可完全躲进掩体） | — | — |

## 三、技术要点

- **渲染管线**：`WebGLRenderer`（sRGB 输出 + ACES Filmic 色调映射）→ `EffectComposer` → `RenderPass` + `UnrealBloomPass`。用 `PMREMGenerator` 把 HDRI 卷积成环境贴图，为金属材质提供真实反射。
- **人物**：`Soldier.glb`（glTF 2.0，PBR 贴图 + Mixamo 骨骼），含 Idle / Walk / Run 动画，`AnimationMixer` 驱动；按包围盒归一化到 1.8m 身高。
- **第一人称手部**：护手手套 + 四指 + 护腕 + 前臂，枪械由双手明确支撑，不再是“悬空枪”。
- **枪械表面**：程序化生成的拉丝划痕 / 边角积灰 / 油污贴图，用作 roughnessMap + bumpMap。
- **体积光与贴花**：四座灯塔带加性混合光锥（配合 Bloom 出光柱），地面 24 处随机油渍/焦痕贴花。
- **敌人 AI**：巡逻 / 追击 / 掩体三态状态机；腿部动画由 `Run`、`Idle` 片段驱动，上半身每帧程序化覆盖为持枪瞄准姿势（含开火后坐与受击抖动），枪械按双手骨骼位置自动对位。开火前做视线射线检测，玩家进掩体后不再被隔墙命中。
- **命中判定**：不在 `SkinnedMesh` 上做射线（需每帧骨骼更新，开销大），而是在敌人 `group` 上挂不可见的头部球体 / 躯干盒体 hitbox，`Raycaster` 直接命中，头部击杀。
- **枪械**：无合适 CC0 写实枪模，改用**程序化硬表面建模**——`ExtrudeGeometry` + 圆角矩形 Shape 做倒角件，每把枪 20~30 个零件（机匣 / 护木 / 散热孔 / 枪管 / 制退器 / 弯曲弹匣 / 握把 / 枪托 / 导轨齿 / 光学镜 / 拉栓 / 脚架），配合 `metalness≈0.95` 与 HDRI 反射出金属质感。
- **贴图**：地面 / 金属墙板的漫反射、法线、粗糙度全部由 Canvas 程序化生成；法线贴图从灰度高度图用 Sobel 算子生成，零外部图片依赖。
- **光照标定**：r128 无颜色管理，十六进制颜色需 `convertSRGBToLinear()` 才不至于整体发白；棚拍 HDRI 计权很亮，场景构件只用 `envMapIntensity≈0.015` 做极弱补光，枪械保留 0.35 以出反射。
- **音效**：WebAudio 实时合成（噪声爆破 + 振荡器），无音频文件。

## 四、目录结构

```
index.html            入口与 HUD
game.js               全部游戏逻辑（约 1.5k 行）
three.min.js          Three.js r128
js/                   GLTFLoader / RGBELoader / 后期处理模块
assets/models/soldier.glb   角色模型（2.1MB）
assets/studio_1k.hdr        环境光照贴图（1.7MB）
```

## 五、素材来源与致谢

- [three.js](https://threejs.org/) — MIT，`soldier.glb` 取自官方 examples，仅作学习演示
- [Poly Haven](https://polyhaven.com/) — `studio_small_03` HDRI，CC0
- 其余几何、贴图、音效均为本项目程序化生成

## 六、许可

MIT（见 `LICENSE`）。素材遵循各自原始许可。
