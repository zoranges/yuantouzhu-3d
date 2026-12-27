# 云游鼋头渚 · v7 步行与喷气飞行导览科研项目书

本项目使用 A4 竖版，正文由 ctexart、XeLaTeX 和 BibTeX 排版，保持匿名。建议使用 TeX Live 2026 完整版或带中文支持的较新 TeX Live。所有图片和插图均已放入本目录，无需浏览器、游戏工程或网络。

## 编译方法

解压后在 main.tex 所在目录依次运行以下命令。

```
xelatex -interaction=nonstopmode -halt-on-error main.tex
bibtex main
xelatex -interaction=nonstopmode -halt-on-error main.tex
xelatex -interaction=nonstopmode -halt-on-error main.tex
```

生成的 main.pdf 为匿名评审稿。也可以在支持 XeLaTeX 的在线编辑器中使用 main.tex 作为入口，打开 BibTeX 自动编译。源文件与题录均采用 UTF-8。

可选的一键检查需要 Python 与 PyMuPDF。在本目录运行 `python build-paper.py` 可重新编译正文，检查 A4 七页版式、参考文献链接和匿名元数据，并在 proof 文件夹输出逐页校样。参数 `--check-only` 仅检查现有 PDF。参数 `--verify-tests` 仅适用于保留完整景区代码、Node.js 及依赖的开发目录，可核验文中报告的测试总数。上述脚本不会制作压缩包。

## 文件说明

- main.tex 包含摘要、正文、公式、图题、图表、引文与交叉引用。页面中的图、表和正文依次排版，章节分页可按正文长度调整。
- bridge.tex 是按项目桥面轮廓与拱券参数绘制的 TikZ 侧立面。
- refs.bib 保存文献题录与可点击链接。main.bbl 为编译生成的参考文献，以便只调整正文时直接使用。
- assets 内含路线图、场景引擎截图、樱树分层图、飞行场景与手机定位示例。位置界面采用模拟输入。
- 版面字体采用 TeX Live 提供的 Fandol 和 TeX Gyre Termes。

九段长度按各段原始数据求和，包含重合路段。软件测试数据反映模型的运行情况。请保留参考文献、数据署名和模拟定位说明。

本版按景区公布的船长、船宽和最高桅杆尺寸设定七桅帆船的尺度。林相、驳岸和水面波纹参考实拍进行视觉重建。样株位于模型平面坐标 (731,103)，主冠与低枝共有 870 组花枝贴片，另含 220 朵实例花。该计数只适用于图示样株。

本版使用引擎内新版步行和飞行画面。喷气背包仅供虚拟游览，喷焰为视觉模拟。方向键、摇杆和升降按钮支持触屏，手机界面截图来自浏览器触控模拟。
