# 曼哈顿总部素材说明

## 窗外照片

按浏览器本机时间选取照片。各张照片来自不同日期和不同镜头，时段按画面氛围安排，不代表对应的实际拍摄时间。公开版对大图缩放并重新编码为 JPEG，仅在场景中做取景和投影。每个投影后的窗景沿用对应照片的许可。

- 22–05 时，Nan Palmero，[Empire State Building at Night from Top of the Rock (26453941607).jpg](https://commons.wikimedia.org/wiki/File:Empire_State_Building_at_Night_from_Top_of_the_Rock_(26453941607).jpg)，[CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)
- 05–08 时，dconvertini，[View from Top of The Rock, Rockefeller Center1.jpg](https://commons.wikimedia.org/wiki/File:View_from_Top_of_The_Rock,_Rockefeller_Center1.jpg)，[CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/)
- 08–11 时，VillageHero，[Manhattan from Top of the Rock 3 (New York) (44520240754).jpg](https://commons.wikimedia.org/wiki/File:Manhattan_from_Top_of_the_Rock_3_(New_York)_(44520240754).jpg)，[CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/)
- 11–16 时，Dillan Payne，[New York City Skyline from Top of the Rock, January 11 2026.jpg](https://commons.wikimedia.org/wiki/File:New_York_City_Skyline_from_Top_of_the_Rock,_January_11_2026.jpg)，[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- 16–18 时，Domenico Convertini，[Sunset from Top of The Rock, Rockefeller Center (51197171852).jpg](https://commons.wikimedia.org/wiki/File:Sunset_from_Top_of_The_Rock,_Rockefeller_Center_(51197171852).jpg)，[CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/)
- 18–20 时，Daniel Schwen，[NYC TotR night.jpg](https://commons.wikimedia.org/wiki/File:NYC_TotR_night.jpg)，[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- 20–22 时，dconvertini，[View from Top of The Rock, Rockefeller Center16.jpg](https://commons.wikimedia.org/wiki/File:View_from_Top_of_The_Rock,_Rockefeller_Center16.jpg)，[CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/)

## Other assets

* The employee and executive heads use Mint's [East Asian Man Head](https://mint.gg/free-3d-models/east-asian-man-head) and [East Asian Woman Head](https://mint.gg/free-3d-models/east-asian-woman-head), both [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). These are static textured meshes. The office adds reduced geometry for distance, skeletal attachment, gaze and expression animation, and shape variations.
* Face shapes use a multi-view reconstruction from [Yukihiro Iwayama’s Full Body Photogrammetry](https://github.com/HappyOcean/Full_Body_Photogrammetry), depth sampled from [Digital Reality Lab’s HSRD-100](https://huggingface.co/datasets/digitalrealitylab/HSRD-100), scans published by Thunk3D and Diana Liu, an Asian head sculpt and MakeHuman targets. The office fits these surfaces to the two textured heads, sculpts each employee’s features and generates hair strands on the fitted scalp. See [model credits](assets/office-people-CREDITS.txt) for individual works, changes and licences.
* Clothing, hands and shoes are adapted for the office rigs with the developer's permission. The MIT code license does not relicense third-party source art. See [model credits](assets/office-people-CREDITS.txt) for MakeHuman hm08 (CC0) and Lee Perry-Smith (CC BY 3.0) attribution.
* First-person hands use [WebXR generic-hand](https://github.com/immersive-web/webxr-input-profiles) under [MIT](assets/webxr-LICENSE.md).
* Office textures from Poly Haven under CC0 — [parquet](https://polyhaven.com/a/herringbone_parquet), [terrazzo](https://polyhaven.com/a/terrazzo_tiles), [veneer](https://polyhaven.com/a/white_oak_veneer).
* The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217. Runtime joint directions sampled from [CMU BVH](https://github.com/una-dinosauria/cmu-mocap/tree/master/data) sequences 07_01, 09_01, 22_14, 49_02, 79_38, 79_90, 79_93 and 111_03. No raw recordings included.
* Three.js (MIT), Manrope and Fraunces (OFL) are installed by npm. See the respective license files in the installed packages.

## 界面字体

随应用分发的 WOFF2 为保留可变字重的界面字符子集，已重命名，采用 SIL Open Font License 1.1。版权与完整许可见 `fonts/` 内的对应文件。

- Office Latin 源自 [DM Sans](https://github.com/google/fonts/tree/main/ofl/dmsans)，见 `latin-OFL.txt`。
- Office Display 源自 [Newsreader](https://github.com/google/fonts/tree/main/ofl/newsreader)，见 `display-OFL.txt`。
- Office Hans 源自 [Noto Sans SC](https://github.com/notofonts/noto-cjk/tree/main/Sans)，见 `hans-OFL.txt`。
- Office Song 源自 [Noto Serif SC](https://github.com/notofonts/noto-cjk/tree/main/Serif)，见 `song-OFL.txt`。
