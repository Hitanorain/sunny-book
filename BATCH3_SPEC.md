# SunnyBook · Batch 3 扩课定稿规格书（10 个新单元）

> **状态**：✅ 已完成批量生图（`gemini-nano-banana-3`，60 张 `768×768` WebP 全量目检通过）、双语配音（`gemini-3.8-flash-tts`，226 条 MP3 零串轨）、`A1–A4` 严格递增重排与本地验收。

---

## 一、全馆 23 单元的 `A1 → A4` 严格递增编排总表

采用**方案 A（阶段独立编号 + 三层严格递增）**：
1. **全局顺排**：`BOOKS` 数组与首页「全部已上线」视图严格按 `A1 → A2 → A3 → A4` 排列，并在「全部已上线」视图中添加阶段分组标题条。
2. **阶段内递增**：同阶段按词长、句型变化度由易到难排列。
3. **单本内递增**：每本 6 页按短词/高频词 → 长词/双词短语，或自然认知顺序排列。
4. **零进度损失**：老单元仅更新展示 `badge` 与数组位置，**严禁修改原有 `book.id`**（用户进度按 `book.id` 存储在 `localStorage`）。

| 阶段 | 新编号 | `book.id` | 英文标题 | 中文标题 | 状态 | 核心句型 / 词数 |
|---|---|---|---|---|---|---|
| **🌱 A1 起步** | `A1-1` | `colors` | My Colorful World | 五彩世界 | 已有 | `The ___ is ___.` (4 词) |
| 🌱 A1 起步 | `A1-2` | `count` | Count with Me | 一起数一数 | 已有 | `I see [num] ___.` (4 词) |
| 🌱 A1 起步 | `A1-3` | `family` | Meet My Family | 我的家人 | 已有 | `This is my ___.` (4 词) |
| 🌱 A1 起步 | `A1-4` | `body` | Look at Me! | 看看我 | **新增** | `Look at my ___.` (4 词) |
| 🌱 A1 起步 | `A1-5` | `toys` | My Toys | 我的玩具 | **新增** | `I have a ___.` (4 词) |
| 🌱 A1 起步 | `A1-6` | `classroom` | My Classroom | 我的教室 | **新增** | `Here is my ___.` (4 词) |
| 🌱 A1 起步 | `A1-7` | `big_little` | Big and Little | 大与小 | 已有 | `The ___ is ___.` (4 词) |
| 🌱 A1 起步 | `A1-8` | `hot_cold` | Hot and Cold | 冷与热 | **新增** | `The ___ is ___.` (4 词) |
| **🌿 A2 成长** | `A2-1` | `fruit` | Yummy Fruit | 香甜水果 | 已有 | `I like ___.` (3 词) |
| 🌿 A2 成长 | `A2-2` | `feelings` | How Do I Feel? | 我的心情 | 已有 | `I am ___.` (3 词) |
| 🌿 A2 成长 | `A2-3` | `animals_can` | Animals Can Move! | 动物本领大 | 已有 | `A ___ can ___.` (4 词) |
| 🌿 A2 成长 | `A2-4` | `farm` | On the Farm | 快乐农场 | 已有 | `The ___ says ___.` (4 词) |
| 🌿 A2 成长 | `A2-5` | `weather` | Look at the Weather | 看天气 | 已有 | `It is ___ today.` (4 词) |
| 🌿 A2 成长 | `A2-6` | `shapes` | Shapes Around Me | 身边的形状 | **新增** | `The ___ is a ___.` (5 词) |
| 🌿 A2 成长 | `A2-7` | `house` | In My House | 温馨小家 | **新增** | `I am in the ___.` (5–6 词) |
| 🌿 A2 成长 | `A2-8` | `breakfast` | Breakfast Time | 美味早餐 | **新增** | `I want some ___, please.` (5 词) |
| **🌳 A3 拓展** | `A3-1` | `vehicles` | Things That Go | 交通工具 | 已有 | `Here comes the ___.` (4–5 词) |
| 🌳 A3 拓展 | `A3-2` | `clothes` | Getting Dressed | 穿好衣服 | 已有 | `I put on my ___.` (5 词) |
| 🌳 A3 拓展 | `A3-3` | `bugs` | Little Bugs | 花园小虫子 | **新增** | `The ___ is in the garden.` (6 词) |
| 🌳 A3 拓展 | `A3-4` | `sea` | In the Sea | 奇妙海洋 | **新增** | `The ___ lives in the sea.` (6 词) |
| 🌳 A3 拓展 | `A3-5` | `sunny_day` | My Sunny Day | 我的一天 | 已有 | `I [verb] ...` (4–6 词) |
| 🌳 A3 拓展 | `A3-6` | `beach` | At the Beach | 海滩时光 | **新增** | `We [verb] ...` (4–6 词) |
| **🚀 A4 冲刺** | `A4-1` | `momo` | Where Is Momo? | 小猫莫莫在哪里？ | 已有（归入 A4） | `The cat is [prep] the ___.` (6–7 词) |

---

## 二、10 个新增单元完整内容（已定稿）

### 1. `A1-4` · `body` · Look at Me!（看看我 · 身体五官）
- **stage**: `s1` · **badge**: `A1-4 · 身体五官` · **主角参考图**: Lulu (`day_eat.webp`)
- **focus**: `eyes · ears · nose · mouth · hands · feet` · **cover**: `body_eyes.webp`

| 页 | `id` | 英文 `en` | `kw` | 中文 `zh` | 填空干扰项 | 插画要点 |
|---|---|---|---|---|---|---|
| 1 | `body_eyes` | Look at my eyes. | `eyes` | 看我的眼睛。 | `ears`, `feet` | Lulu 笑眯眯指着自己亮晶晶的双眼 |
| 2 | `body_ears` | Look at my ears. | `ears` | 看我的耳朵。 | `nose`, `hands` | Lulu 双手放在耳后，俏皮地听小鸟唱歌 |
| 3 | `body_nose` | Look at my nose. | `nose` | 看我的鼻子。 | `mouth`, `eyes` | Lulu 轻点自己的鼻尖，一只小蝴蝶停在花朵旁 |
| 4 | `body_mouth` | Look at my mouth. | `mouth` | 看我的嘴巴。 | `ears`, `feet` | Lulu 开心张嘴大笑/唱歌，手指着笑脸嘴巴 |
| 5 | `body_hands` | Look at my hands. | `hands` | 看我的双手。 | `eyes`, `nose` | Lulu 开心举起干干净净的两只小手招手 |
| 6 | `body_feet` | Look at my feet. | `feet` | 看我的双脚。 | `mouth`, `hands` | Lulu 光着脚坐在阳光野餐垫上晃动双脚 |

- **Quiz (`q_body_1`–`q_body_5`)**：
  1. `q_body_1`: What do you use to see a rainbow? / 你用哪个部位看彩虹？ → `body_eyes` (`body_ears`, `body_hands`, `body_feet`)
  2. `q_body_2`: What do you use to hear a bird sing? / 你用哪个部位听小鸟唱歌？ → `body_ears` (`body_nose`, `body_mouth`, `body_feet`)
  3. `q_body_3`: What do you use to smell a sweet flower? / 你用哪个部位闻香香的花儿？ → `body_nose` (`body_eyes`, `body_ears`, `body_hands`)
  4. `q_body_4`: What do you use to clap and wave hello? / 你用哪个部位拍手和招手打招呼？ → `body_hands` (`body_feet`, `body_eyes`, `body_nose`)
  5. `q_body_5`: What do you use to jump and run in the grass? / 你用哪个部位在草地上跳和跑？ → `body_feet` (`body_mouth`, `body_hands`, `body_ears`)

---

### 2. `A1-5` · `toys` · My Toys（我的玩具）
- **stage**: `s1` · **badge**: `A1-5 · 我的玩具` · **参考图**: `size_elephant_big.webp` / `feel_happy.webp`
- **focus**: `ball · kite · doll · drum · robot · teddy bear` · **cover**: `toy_teddy.webp`

| 页 | `id` | 英文 `en` | `kw` | 中文 `zh` | 填空干扰项 | 插画要点 |
|---|---|---|---|---|---|---|
| 1 | `toy_ball` | I have a ball. | `ball` | 我有一个球。 | `kite`, `drum` | 阳光草地/木地板上色彩鲜亮的圆球 |
| 2 | `toy_kite` | I have a kite. | `kite` | 我有一个风筝。 | `robot`, `ball` | 迎风飘着彩带尾巴的菱形风筝 |
| 3 | `toy_doll` | I have a doll. | `doll` | 我有一个布娃娃。 | `robot`, `drum` | 穿碎花裙的温柔手绘布娃娃 |
| 4 | `toy_drum` | I have a drum. | `drum` | 我有一面鼓。 | `teddy bear`, `ball` | 红黄配色玩具小鼓与一对木鼓槌 |
| 5 | `toy_robot` | I have a robot. | `robot` | 我有一个机器人。 | `doll`, `kite` | 圆润可爱、带彩色按钮和笑脸的铁皮玩具机器人 |
| 6 | `toy_teddy` | I have a teddy bear. | `teddy bear` | 我有一只泰迪熊。 | `kite`, `doll` | 毛茸茸、系红领结的温暖棕色泰迪熊 |

- **Quiz (`q_toy_1`–`q_toy_5`)**：
  1. `q_toy_1`: Which toy can fly high in the windy sky? / 哪个玩具能在有风的天空高高飞起来？ → `toy_kite` (`toy_ball`, `toy_drum`, `toy_robot`)
  2. `q_toy_2`: Which toy makes a loud boom-boom sound when you tap it? / 敲一敲会发出咚咚响的是哪个玩具？ → `toy_drum` (`toy_kite`, `toy_doll`, `toy_teddy`)
  3. `q_toy_3`: Which fluffy brown toy bear is great to hug at bedtime? / 哪只毛茸茸的棕色小熊玩具睡觉时抱起来很舒服？ → `toy_teddy` (`toy_robot`, `toy_ball`, `toy_drum`)
  4. `q_toy_4`: Which round toy can you bounce and kick outside? / 哪个圆圆的玩具可以在户外拍和踢？ → `toy_ball` (`toy_kite`, `toy_doll`, `toy_robot`)
  5. `q_toy_5`: Which shiny toy has buttons and walks like a machine? / 哪个亮晶晶、带按钮的玩具像机器一样会走路？ → `toy_robot` (`toy_teddy`, `toy_drum`, `toy_doll`)

---

### 3. `A1-6` · `classroom` · My Classroom（我的教室 · 教室文具）
- **stage**: `s1` · **badge**: `A1-6 · 教室文具` · **参考图**: `size_elephant_big.webp`
- **focus**: `book · ruler · pencil · crayon · eraser · backpack` · **cover**: `cls_backpack.webp`

| 页 | `id` | 英文 `en` | `kw` | 中文 `zh` | 填空干扰项 | 插画要点 |
|---|---|---|---|---|---|---|
| 1 | `cls_book` | Here is my book. | `book` | 这是我的书。 | `pencil`, `ruler` | 阳光木课桌上摊开的彩色绘本（画面无文字） |
| 2 | `cls_ruler` | Here is my ruler. | `ruler` | 这是我的尺子。 | `crayon`, `backpack` | 淡黄色木尺（仅画刻度线，不画数字） |
| 3 | `cls_pencil` | Here is my pencil. | `pencil` | 这是我的铅笔。 | `ruler`, `backpack` | 削得尖尖的经典黄杆粉橡皮头铅笔 |
| 4 | `cls_crayon` | Here is my crayon. | `crayon` | 这是我的蜡笔。 | `eraser`, `book` | 鲜亮彩色蜡笔和几道彩虹笔触（无文字包装） |
| 5 | `cls_eraser` | Here is my eraser. | `eraser` | 这是我的橡皮。 | `book`, `pencil` | 粉蓝双色经典橡皮擦在素描纸旁 |
| 6 | `cls_backpack` | Here is my backpack. | `backpack` | 这是我的书包。 | `eraser`, `crayon` | 可爱圆润的蓝黄小书包放在小木椅旁 |

- **Quiz (`q_cls_1`–`q_cls_5`)**：
  1. `q_cls_1`: What do you use to write your name on paper? / 你在纸上写名字时用什么？ → `cls_pencil` (`cls_book`, `cls_ruler`, `cls_backpack`)
  2. `q_cls_2`: What do you use to color a bright rainbow picture? / 给彩虹画涂上漂亮的颜色用什么？ → `cls_crayon` (`cls_eraser`, `cls_ruler`, `cls_book`)
  3. `q_cls_3`: What do you use to rub away a pencil mistake? / 铅笔写错了，用什么擦掉？ → `cls_eraser` (`cls_pencil`, `cls_backpack`, `cls_crayon`)
  4. `q_cls_4`: What do you use to measure how long a line is? / 量一量线条有多长要用什么？ → `cls_ruler` (`cls_book`, `cls_eraser`, `cls_pencil`)
  5. `q_cls_5`: What do you wear on your back to carry your school things? / 去上学时背在背上装文具的是什么？ → `cls_backpack` (`cls_crayon`, `cls_ruler`, `cls_eraser`)

---

### 4. `A1-8` · `hot_cold` · Hot and Cold（冷与热 · 冷热对比）
- **stage**: `s1` · **badge**: `A1-8 · 冷热对比` · **参考图**: `size_elephant_big.webp`
- **focus**: `hot · cold · warm · cool` · **cover**: `hc_soup_hot.webp`

| 页 | `id` | 英文 `en` | `kw` | 中文 `zh` | 填空干扰项 | 插画要点 |
|---|---|---|---|---|---|---|
| 1 | `hc_soup_hot` | The soup is hot. | `hot` | 汤很烫。 | `cold`, `cool` | 陶瓷碗里冒着袅袅白气的番茄蔬菜热汤配木勺 |
| 2 | `hc_ice_cold` | The ice is cold. | `cold` | 冰块很冷。 | `hot`, `warm` | 晶莹剔透、带寒霜蓝光的几块大冰块 |
| 3 | `hc_tea_hot` | The tea is hot. | `hot` | 茶很烫。 | `cold`, `cool` | 温暖陶瓷茶杯与茶壶，飘出清晰卷曲热气 |
| 4 | `hc_snow_cold` | The snow is cold. | `cold` | 雪很冷。 | `hot`, `warm` | 飘着雪花的冬日松枝与厚厚白雪 |
| 5 | `hc_blanket_warm` | The blanket is warm. | `warm` | 毯子暖暖的。 | `cold`, `cool` | 暖阳下沙发上叠着软绵绵的暖橙色针织毛毯 |
| 6 | `hc_juice_cool` | The juice is cool. | `cool` | 果汁凉凉的。 | `hot`, `warm` | 挂着清凉小水珠的冰镇橙汁杯和吸管（**不要画冰块**） |

- **Quiz (`q_hc_1`–`q_hc_5`)**：
  1. `q_hc_1`: Which hot food do you eat from a bowl with a spoon? / 哪种热腾腾的食物要用勺子从碗里盛着吃？ → `hc_soup_hot` (`hc_ice_cold`, `hc_snow_cold`, `hc_blanket_warm`)
  2. `q_hc_2`: Which cold white thing falls from the sky in winter? / 冬天从天上飘下来、冷冷白白的是什么？ → `hc_snow_cold` (`hc_soup_hot`, `hc_tea_hot`, `hc_juice_cool`)
  3. `q_hc_3`: Which hot drink is steaming in a cozy teacup? / 小茶杯里冒着热气的是什么热饮？ → `hc_tea_hot` (`hc_ice_cold`, `hc_blanket_warm`, `hc_snow_cold`)
  4. `q_hc_4`: Which frozen cubes are very cold? / 哪种冰冻的小方块冰冰凉凉的？ → `hc_ice_cold` (`hc_soup_hot`, `hc_tea_hot`, `hc_blanket_warm`)
  5. `q_hc_5`: Which soft thing keeps you warm on the sofa? / 沙发上哪样软软的东西能让你暖暖的？ → `hc_blanket_warm` (`hc_snow_cold`, `hc_juice_cool`, `hc_ice_cold`)

---

### 5. `A2-6` · `shapes` · Shapes Around Me（身边的形状）
- **stage**: `s2` · **badge**: `A2-6 · 形状认知` · **参考图**: `size_elephant_big.webp`
- **focus**: `circle · square · star · heart · triangle · rectangle` · **cover**: `shp_star.webp`

| 页 | `id` | 英文 `en` | `kw` | 中文 `zh` | 填空干扰项 | 插画要点 |
|---|---|---|---|---|---|---|
| 1 | `shp_circle` | The clock is a circle. | `circle` | 时钟是圆形的。 | `square`, `star` | 墙上正圆形木框挂钟（仅画刻度点与指针，**无数字**） |
| 2 | `shp_square` | The window is a square. | `square` | 窗户是正方形的。 | `circle`, `triangle` | 四条边等长的正方格木框晴空窗 |
| 3 | `shp_star` | The cookie is a star. | `star` | 饼干是星形的。 | `square`, `rectangle` | 小白盘上金黄酥脆的五角星曲奇 |
| 4 | `shp_heart` | The balloon is a heart. | `heart` | 气球是心形的。 | `triangle`, `square` | 晴空下飘起的鲜红色心形气球 |
| 5 | `shp_triangle` | The tent is a triangle. | `triangle` | 帐篷是三角形的。 | `rectangle`, `heart` | 草地上清晰等腰三角形露营帐篷 |
| 6 | `shp_rectangle` | The door is a rectangle. | `rectangle` | 门是长方形的。 | `circle`, `star` | 竖长方形的温馨淡蓝小屋木门 |

- **Quiz (`q_shp_1`–`q_shp_5`)**：
  1. `q_shp_1`: Which shape is round like a clock with no corners? / 哪种形状像时钟一样圆圆的、没有角？ → `shp_circle` (`shp_square`, `shp_triangle`, `shp_rectangle`)
  2. `q_shp_2`: Which shape has four equal sides like a window? / 哪种形状像窗户一样有四条一样长的边？ → `shp_square` (`shp_circle`, `shp_star`, `shp_heart`)
  3. `q_shp_3`: Which shape has three sides like a camping tent? / 哪种形状像小帐篷一样有三条边？ → `shp_triangle` (`shp_rectangle`, `shp_circle`, `shp_heart`)
  4. `q_shp_4`: Which shape has two long sides and two short sides like a door? / 哪种形状像门一样有两条长边和两条短边？ → `shp_rectangle` (`shp_triangle`, `shp_star`, `shp_circle`)
  5. `q_shp_5`: Which picture shows a yummy cookie shaped like a star? / 哪张图是星星形状的美味饼干？ → `shp_star` (`shp_square`, `shp_heart`, `shp_rectangle`)

---

### 6. `A2-7` · `house` · In My House（温馨小家 · 居家房间）
- **stage**: `s2` · **badge**: `A2-7 · 居家房间` · **主角参考图**: Lulu (`day_eat.webp`)
- **focus**: `kitchen · bedroom · bathroom · garden · living room · dining room` · **cover**: `hs_living_room.webp`

| 页 | `id` | 英文 `en` | `kw` | 中文 `zh` | 填空干扰项 | 插画要点 |
|---|---|---|---|---|---|---|
| 1 | `hs_kitchen` | I am in the kitchen. | `kitchen` | 我在厨房里。 | `bedroom`, `garden` | Lulu 在阳光厨房里站在炉灶与料理台旁开心地搅拌面糊 |
| 2 | `hs_bedroom` | I am in the bedroom. | `bedroom` | 我在卧室里。 | `bathroom`, `kitchen` | Lulu 坐在铺着软被子和抱枕的温馨小床上看绘本 |
| 3 | `hs_bathroom` | I am in the bathroom. | `bathroom` | 我在浴室里。 | `living room`, `garden` | Lulu 在带浴缸和洗手池的明亮浴室里搓泡泡洗手 |
| 4 | `hs_garden` | I am in the garden. | `garden` | 我在花园里。 | `living room`, `dining room` | Lulu 在屋外阳光花园里提着小水壶给盛开的鲜花浇水 |
| 5 | `hs_living_room` | I am in the living room. | `living room` | 我在客厅里。 | `dining room`, `bedroom` | Lulu 靠在明亮客厅的大沙发上，旁有地毯、落地灯与书架 |
| 6 | `hs_dining_room` | I am in the dining room. | `dining room` | 我在餐厅里。 | `bathroom`, `kitchen` | Lulu 坐在摆满碗盘与花瓶的温暖木质餐桌前 |

- **Quiz (`q_hs_1`–`q_hs_5`)**：
  1. `q_hs_1`: Which room has a cozy bed where you sleep at night? / 哪个房间有舒服的小床，晚上可以在里面睡觉？ → `hs_bedroom` (`hs_kitchen`, `hs_bathroom`, `hs_garden`)
  2. `q_hs_2`: Which room has a stove where we cook yummy meals? / 哪个房间有炉灶，可以做香喷喷的饭菜？ → `hs_kitchen` (`hs_bedroom`, `hs_living_room`, `hs_garden`)
  3. `q_hs_3`: Which room has a sink and a bathtub to wash up? / 哪个房间有洗手池和浴缸，可以洗漱洗澡？ → `hs_bathroom` (`hs_dining_room`, `hs_kitchen`, `hs_living_room`)
  4. `q_hs_4`: Which room has a big comfy sofa where the family relaxes together? / 哪个房间有舒服的大沙发，一家人一起休息？ → `hs_living_room` (`hs_bathroom`, `hs_bedroom`, `hs_garden`)
  5. `q_hs_5`: Where outside the house do pretty flowers grow in the sun? / 房子外面哪里在阳光下开着漂亮的花儿？ → `hs_garden` (`hs_kitchen`, `hs_dining_room`, `hs_bedroom`)

---

### 7. `A2-8` · `breakfast` · Breakfast Time（美味早餐）
- **stage**: `s2` · **badge**: `A2-8 · 美味早餐` · **参考图**: `size_elephant_big.webp`
- **focus**: `milk · bread · eggs · juice · cereal · pancakes` · **cover**: `brk_pancakes.webp`

| 页 | `id` | 英文 `en` | `kw` | 中文 `zh` | 填空干扰项 | 插画要点 |
|---|---|---|---|---|---|---|
| 1 | `brk_milk` | I want some milk, please. | `milk` | 请给我一些牛奶。 | `bread`, `eggs` | 阳光早餐桌上一杯洁白新鲜的牛奶与小玻璃奶壶 |
| 2 | `brk_bread` | I want some bread, please. | `bread` | 请给我一些面包。 | `juice`, `cereal` | 盘里金黄香酥的烤吐司面包片配一小块黄油 |
| 3 | `brk_eggs` | I want some eggs, please. | `eggs` | 请给我一些鸡蛋。 | `milk`, `pancakes` | 瓷盘里两颗金黄太阳蛋（亮黄蛋黄清晰醒目） |
| 4 | `brk_juice` | I want some juice, please. | `juice` | 请给我一些果汁。 | `bread`, `eggs` | 一杯鲜榨金黄橙汁，旁边放着切开的新鲜橙子 |
| 5 | `brk_cereal` | I want some cereal, please. | `cereal` | 请给我一些麦片。 | `milk`, `pancakes` | 圆碗里装满脆脆谷物麦片圈、牛奶、蓝莓和小勺 |
| 6 | `brk_pancakes` | I want some pancakes, please. | `pancakes` | 请给我一些松饼。 | `cereal`, `juice` | 叠得高高软软的金黄松饼，淋着枫糖浆并点缀草莓 |

- **Quiz (`q_brk_1`–`q_brk_5`)**：
  1. `q_brk_1`: Which white drink comes from cows and makes you strong? / 哪种白色的饮品来自奶牛、能让你变强壮？ → `brk_milk` (`brk_bread`, `brk_eggs`, `brk_pancakes`)
  2. `q_brk_2`: Which sweet drink is squeezed from fresh oranges? / 哪种甜甜的饮品是用新鲜橙子榨出来的？ → `brk_juice` (`brk_milk`, `brk_cereal`, `brk_bread`)
  3. `q_brk_3`: Which warm, fluffy round breakfast comes in a stack with syrup? / 哪种暖暖软软、圆圆的早餐叠成一摞，还淋着糖浆？ → `brk_pancakes` (`brk_eggs`, `brk_milk`, `brk_cereal`)
  4. `q_brk_4`: Which crunchy breakfast do you eat in a bowl with a spoon? / 哪种脆脆的早餐放在碗里用勺子吃？ → `brk_cereal` (`brk_bread`, `brk_juice`, `brk_eggs`)
  5. `q_brk_5`: Which breakfast food is toasted into golden slices? / 哪种早餐被烤成金黄色的切片？ → `brk_bread` (`brk_pancakes`, `brk_milk`, `brk_cereal`)

---

### 8. `A3-3` · `bugs` · Little Bugs（花园小虫子）
- **stage**: `s3` · **badge**: `A3-3 · 花园观察` · **参考图**: `size_elephant_big.webp`
- **focus**: `bee · ant · snail · spider · ladybug · butterfly` · **cover**: `bug_butterfly.webp`

| 页 | `id` | 英文 `en` | `kw` | 中文 `zh` | 填空干扰项 | 插画要点 |
|---|---|---|---|---|---|---|
| 1 | `bug_bee` | The bee is in the garden. | `bee` | 小蜜蜂在花园里。 | `snail`, `spider` | 毛茸茸黄黑条纹微笑小蜜蜂在向日葵花朵边飞舞 |
| 2 | `bug_ant` | The ant is in the garden. | `ant` | 小蚂蚁在花园里。 | `butterfly`, `bee` | 可爱棕色小蚂蚁搬着一片绿叶走在阳光花园小径上 |
| 3 | `bug_snail` | The snail is in the garden. | `snail` | 蜗牛在花园里。 | `spider`, `butterfly` | 背着清晰螺旋花纹小壳的微笑小蜗牛在草地石阶上爬 |
| 4 | `bug_spider` | The spider is in the garden. | `spider` | 蜘蛛在花园里。 | `ant`, `ladybug` | 呆萌友好的微笑小蜘蛛坐在晨露闪闪的树枝蛛网上 |
| 5 | `bug_ladybug` | The ladybug is in the garden. | `ladybug` | 瓢虫在花园里。 | `snail`, `bee` | 鲜红色带黑色圆点的小瓢虫停在翠绿树叶上 |
| 6 | `bug_butterfly` | The butterfly is in the garden. | `butterfly` | 蝴蝶在花园里。 | `ladybug`, `ant` | 展开橙蓝绚丽大翅膀的蝴蝶在雏菊花丛上方翩翩飞 |

- **Quiz (`q_bug_1`–`q_bug_5`)**：
  1. `q_bug_1`: Which yellow-and-black bug buzzes around flowers and makes honey? / 哪种黄黑条纹的小虫在花丛边嗡嗡飞、还会酿蜜？ → `bug_bee` (`bug_snail`, `bug_spider`, `bug_ladybug`)
  2. `q_bug_2`: Which red bug has little black spots on its back? / 哪种红色的小虫背上有黑色的小圆点？ → `bug_ladybug` (`bug_ant`, `bug_butterfly`, `bug_snail`)
  3. `q_bug_3`: Which slow little bug carries a swirly shell on its back? / 哪种慢吞吞的小家伙背着一个螺旋小壳？ → `bug_snail` (`bug_bee`, `bug_spider`, `bug_butterfly`)
  4. `q_bug_4`: Which bug has big colorful wings and flutters over flowers? / 哪种小虫有五彩的大翅膀、在花朵上翩翩起舞？ → `bug_butterfly` (`bug_ant`, `bug_snail`, `bug_spider`)
  5. `q_bug_5`: Which little bug weaves a shiny web between the twigs? / 哪种小虫在树枝间织出一张亮晶晶的网？ → `bug_spider` (`bug_bee`, `bug_ladybug`, `bug_ant`)

---

### 9. `A3-4` · `sea` · In the Sea（奇妙海洋）
- **stage**: `s3` · **badge**: `A3-4 · 奇妙海洋` · **参考图**: `size_whale_big.webp`
- **focus**: `whale · shark · crab · dolphin · starfish · octopus` · **cover**: `sea_dolphin.webp`

| 页 | `id` | 英文 `en` | `kw` | 中文 `zh` | 填空干扰项 | 插画要点 |
|---|---|---|---|---|---|---|
| 1 | `sea_whale` | The whale lives in the sea. | `whale` | 鲸鱼住在海里。 | `crab`, `starfish` | 友好蓝鲸在海面游动并从背部喷出欢快小水柱 |
| 2 | `sea_shark` | The shark lives in the sea. | `shark` | 鲨鱼住在海里。 | `starfish`, `crab` | 绘本风友善微笑的灰蓝小鲨鱼带着醒目背鳍游过珊瑚礁 |
| 3 | `sea_crab` | The crab lives in the sea. | `crab` | 螃蟹住在海里。 | `whale`, `octopus` | 鲜红可爱小螃蟹举着两只大钳子在海底细沙上横着走 |
| 4 | `sea_dolphin` | The dolphin lives in the sea. | `dolphin` | 海豚住在海里。 | `octopus`, `whale` | 欢快的灰蓝色海豚跃出阳光闪耀的碧蓝海浪 |
| 5 | `sea_starfish` | The starfish lives in the sea. | `starfish` | 海星住在海里。 | `shark`, `dolphin` | 明亮橙粉色五角海星停在清澈海底的珊瑚沙上 |
| 6 | `sea_octopus` | The octopus lives in the sea. | `octopus` | 章鱼住在海里。 | `dolphin`, `shark` | 微笑的紫红色萌萌小章鱼在海水中舒展八条触手 |

- **Quiz (`q_sea_1`–`q_sea_5`)**：
  1. `q_sea_1`: Which sea animal has eight long arms? / 哪种海洋动物有八条长长的触手？ → `sea_octopus` (`sea_whale`, `sea_crab`, `sea_dolphin`)
  2. `q_sea_2`: Which red sea animal has two claws and walks sideways? / 哪种红色的海洋动物有两只大钳子、横着走？ → `sea_crab` (`sea_shark`, `sea_starfish`, `sea_whale`)
  3. `q_sea_3`: Which friendly sea animal loves to leap out of the waves? / 哪种友好的海洋动物喜欢跃出海浪？ → `sea_dolphin` (`sea_octopus`, `sea_crab`, `sea_starfish`)
  4. `q_sea_4`: Which sea animal has five arms and looks like a star? / 哪种海洋动物有五条腕足、长得像星星？ → `sea_starfish` (`sea_whale`, `sea_shark`, `sea_dolphin`)
  5. `q_sea_5`: Which huge sea animal sprays water from its back? / 哪种巨大的海洋动物会从背上喷水？ → `sea_whale` (`sea_crab`, `sea_octopus`, `sea_starfish`)

---

### 10. `A3-6` · `beach` · At the Beach（海滩时光）
- **stage**: `s3` · **badge**: `A3-6 · 海滩时光` · **主角参考图**: Lulu (`day_eat.webp`) + Leo (`feel_happy.webp`)
- **focus**: `dig · swim · find · fly · build · play` · **cover**: `bch_build.webp`

| 页 | `id` | 英文 `en` | `kw` | 中文 `zh` | 填空干扰项 | 插画要点 |
|---|---|---|---|---|---|---|
| 1 | `bch_dig` | We dig in the sand. | `dig` | 我们在沙子里挖洞。 | `fly`, `swim` | Lulu 和 Leo 拿着彩色小铲子在金色沙滩上开心挖沙坑 |
| 2 | `bch_swim` | We swim in the sea. | `swim` | 我们在海里游泳。 | `build`, `fly` | Lulu 和 Leo 戴着可爱游泳圈在清澈浅蓝色海浪里游泳戏水 |
| 3 | `bch_find` | We find pretty shells. | `find` | 我们捡漂亮的贝壳。 | `swim`, `dig` | Lulu 和 Leo 弯腰在浪花边的沙滩上惊喜地捡粉白贝壳 |
| 4 | `bch_fly` | We fly a big kite. | `fly` | 我们放一个大风筝。 | `dig`, `build` | Lulu 和 Leo 在海风中奔跑放飞一只五彩大风筝 |
| 5 | `bch_build` | We build a sandcastle. | `build` | 我们堆沙堡。 | `swim`, `dig` | Lulu 和 Leo 用小桶堆起带小红旗的精致沙堡 |
| 6 | `bch_play` | We play with a beach ball. | `play` | 我们玩沙滩球。 | `find`, `swim` | Lulu 和 Leo 在沙滩上欢快地互相抛接大号彩色条纹沙滩球 |

- **Quiz (`q_bch_1`–`q_bch_5`)**：
  1. `q_bch_1`: What do Lulu and Leo build out of wet sand with buckets? / Lulu 和 Leo 用小桶和湿沙子搭起了什么？ → `bch_build` (`bch_swim`, `bch_fly`, `bch_find`)
  2. `q_bch_2`: What do Lulu and Leo do with little shovels in the sand? / Lulu 和 Leo 拿着小铲子在沙地上做什么？ → `bch_dig` (`bch_play`, `bch_swim`, `bch_fly`)
  3. `q_bch_3`: What do Lulu and Leo find along the sandy shore? / Lulu 和 Leo 在沙滩边捡到了什么？ → `bch_find` (`bch_build`, `bch_play`, `bch_dig`)
  4. `q_bch_4`: What do Lulu and Leo fly high in the beach breeze? / Lulu 和 Leo 在海风里放起了什么？ → `bch_fly` (`bch_swim`, `bch_find`, `bch_build`)
  5. `q_bch_5`: What do Lulu and Leo do in the cool blue waves? / Lulu 和 Leo 在清凉的蓝色海浪里做什么？ → `bch_swim` (`bch_dig`, `bch_fly`, `bch_play`)

---

## 三、执行清单（明天开工按序完成）

1. **检查图像模型**：确认 Gemini API 是否已开放 Nano Banana 3；若可用，先小测 1–2 张核验画风/角色一致性，否则使用 `gemini-nano-banana-2.1`。
2. **批量生图**：编写 `tools/make-images-batch3.py`，生成 60 张 `768×768` WebP 存入 `images/` 并目检重点图片（形状无数字、果汁无冰块、角色一致、无文字水印）。
3. **批量配音**：编写 `tools/make-voice-batch3.py`（保留防串轨护栏 + 时长校验），生成 60 英文句 + 60 中文句 + 50 测验题 + 新增关键词 MP3（自动跳过已存在的 `kw_swim.mp3` / `kw_fly.mp3`），同步更新 `audio/manifest.js`。
4. **更新课程数据与首页分段 UI**：
   - 更新 `src/books.js`：启用 `s1`–`s4` 四个阶段、按总表重排 23 单元与 `A1-1..A4-1` 编号（保留全部旧 `book.id`）。
   - 更新 `src/app.js` & `style.css`：在「全部已上线」视图下增加 `A1 / A2 / A3 / A4` 阶段分隔标题条。
   - 按两层增量缓存规范递增 `APP_VERSION` / `APP_CACHE`（**不改 `MEDIA_CACHE`**）。
5. **浏览器本地验收 & 推送上线**：检查 0 报错、0 失败请求、图文音正常、横屏布局一屏完整后提交推送。
