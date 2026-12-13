// SunnyBook Japanese Gojuon (五十音 · 46 Basic Hiragana 清音)
// Designed for 4-7 year old zero-foundation learners:
// - 10 color-coded rows (あ行 ~ わ行)
// - Pure kid-friendly Hiragana + Romaji + Katakana peek + real Japanese example words
// - Dedicated studio Tokyo Japanese audio keys: jp_k_<id> (kana) & jp_kw_k_<id> (example word)

export const KANA_ROWS = [
  {
    id: 'row_a',
    name: 'あ行',
    romaji: 'a · i · u · e · o',
    color: '#ff6b9a',
    colorDark: '#d94877',
    colorSoft: '#fff0f5',
    cols: [
      { id: 'a', h: 'あ', k: 'ア', r: 'a', word: 'あひる', wr: 'ahiru', zh: '小鸭子', emoji: '🦆' },
      { id: 'i', h: 'い', k: 'イ', r: 'i', word: 'いぬ', wr: 'inu', zh: '小狗', emoji: '🐶' },
      { id: 'u', h: 'う', k: 'ウ', r: 'u', word: 'うさぎ', wr: 'usagi', zh: '小兔子', emoji: '🐰' },
      { id: 'e', h: 'え', k: 'エ', r: 'e', word: 'えんぴつ', wr: 'enpitsu', zh: '铅笔', emoji: '✏️' },
      { id: 'o', h: 'お', k: 'オ', r: 'o', word: 'おにぎり', wr: 'onigiri', zh: '饭团', emoji: '🍙' },
    ],
  },
  {
    id: 'row_ka',
    name: 'か行',
    romaji: 'ka · ki · ku · ke · ko',
    color: '#ff922b',
    colorDark: '#d96b0b',
    colorSoft: '#fff4e6',
    cols: [
      { id: 'ka', h: 'か', k: 'カ', r: 'ka', word: 'かさ', wr: 'kasa', zh: '雨伞', emoji: '☂️' },
      { id: 'ki', h: 'き', k: 'キ', r: 'ki', word: 'きりん', wr: 'kirin', zh: '长颈鹿', emoji: '🦒' },
      { id: 'ku', h: 'く', k: 'ク', r: 'ku', word: 'くま', wr: 'kuma', zh: '小熊', emoji: '🐻' },
      { id: 'ke', h: 'け', k: 'ケ', r: 'ke', word: 'けしごむ', wr: 'keshigomu', zh: '橡皮擦', emoji: '🧽' },
      { id: 'ko', h: 'こ', k: 'コ', r: 'ko', word: 'ことり', wr: 'kotori', zh: '小鸟', emoji: '🐦' },
    ],
  },
  {
    id: 'row_sa',
    name: 'さ行',
    romaji: 'sa · shi · su · se · so',
    color: '#f59f00',
    colorDark: '#c97a00',
    colorSoft: '#fff9db',
    cols: [
      { id: 'sa',  h: 'さ', k: 'サ', r: 'sa',  word: 'さくら', wr: 'sakura', zh: '樱花', emoji: '🌸' },
      { id: 'shi', h: 'し', k: 'シ', r: 'shi', word: 'しか', wr: 'shika', zh: '小鹿', emoji: '🦌' },
      { id: 'su',  h: 'す', k: 'ス', r: 'su',  word: 'すいか', wr: 'suika', zh: '西瓜', emoji: '🍉' },
      { id: 'se',  h: 'せ', k: 'セ', r: 'se',  word: 'せみ', wr: 'semi', zh: '知了', emoji: '🪲' },
      { id: 'so',  h: 'そ', k: 'ソ', r: 'so',  word: 'そら', wr: 'sora', zh: '天空', emoji: '🌤️' },
    ],
  },
  {
    id: 'row_ta',
    name: 'た行',
    romaji: 'ta · chi · tsu · te · to',
    color: '#40c057',
    colorDark: '#2b8a3e',
    colorSoft: '#ebfbee',
    cols: [
      { id: 'ta',  h: 'た', k: 'タ', r: 'ta',  word: 'たこ', wr: 'tako', zh: '章鱼', emoji: '🐙' },
      { id: 'chi', h: 'ち', k: 'チ', r: 'chi', word: 'ちょうちょ', wr: 'choucho', zh: '蝴蝶', emoji: '🦋' },
      { id: 'tsu', h: 'つ', k: 'ツ', r: 'tsu', word: 'つき', wr: 'tsuki', zh: '月亮', emoji: '🌙' },
      { id: 'te',  h: 'て', k: 'テ', r: 'te',  word: 'てぶくろ', wr: 'tebukuro', zh: '手套', emoji: '🧤' },
      { id: 'to',  h: 'と', k: 'ト', r: 'to',  word: 'とけい', wr: 'tokei', zh: '时钟', emoji: '⏰' },
    ],
  },
  {
    id: 'row_na',
    name: 'な行',
    romaji: 'na · ni · nu · ne · no',
    color: '#20c997',
    colorDark: '#0ca678',
    colorSoft: '#e6fcf5',
    cols: [
      { id: 'na', h: 'な', k: 'ナ', r: 'na', word: 'なす', wr: 'nasu', zh: '茄子', emoji: '🍆' },
      { id: 'ni', h: 'に', k: 'ニ', r: 'ni', word: 'にじ', wr: 'niji', zh: '彩虹', emoji: '🌈' },
      { id: 'nu', h: 'ぬ', k: 'ヌ', r: 'nu', word: 'ぬいぐるみ', wr: 'nuigurumi', zh: '毛绒玩偶', emoji: '🧸' },
      { id: 'ne', h: 'ね', k: 'ネ', r: 'ne', word: 'ねこ', wr: 'neko', zh: '小猫', emoji: '🐱' },
      { id: 'no', h: 'の', k: 'ノ', r: 'no', word: 'のり', wr: 'nori', zh: '海苔', emoji: '🍙' },
    ],
  },
  {
    id: 'row_ha',
    name: 'は行',
    romaji: 'ha · hi · fu · he · ho',
    color: '#339af0',
    colorDark: '#1864ab',
    colorSoft: '#e7f5ff',
    cols: [
      { id: 'ha', h: 'は', k: 'ハ', r: 'ha', word: 'はな', wr: 'hana', zh: '花朵', emoji: '🌼' },
      { id: 'hi', h: 'ひ', k: 'ヒ', r: 'hi', word: 'ひまわり', wr: 'himawari', zh: '向日葵', emoji: '🌻' },
      { id: 'fu', h: 'ふ', k: 'フ', r: 'fu', word: 'ふうせん', wr: 'fuusen', zh: '气球', emoji: '🎈' },
      { id: 'he', h: 'へ', k: 'ヘ', r: 'he', word: 'へび', wr: 'hebi', zh: '小蛇', emoji: '🐍' },
      { id: 'ho', h: 'ほ', k: 'ホ', r: 'ho', word: 'ほし', wr: 'hoshi', zh: '星星', emoji: '⭐' },
    ],
  },
  {
    id: 'row_ma',
    name: 'ま行',
    romaji: 'ma · mi · mu · me · mo',
    color: '#5c7cfa',
    colorDark: '#364fc7',
    colorSoft: '#edf2ff',
    cols: [
      { id: 'ma', h: 'ま', k: 'マ', r: 'ma', word: 'まど', wr: 'mado', zh: '窗户', emoji: '🪟' },
      { id: 'mi', h: 'み', k: 'ミ', r: 'mi', word: 'みかん', wr: 'mikan', zh: '橘子', emoji: '🍊' },
      { id: 'mu', h: 'む', k: 'ム', r: 'mu', word: 'むし', wr: 'mushi', zh: '小虫子', emoji: '🐛' },
      { id: 'me', h: 'め', k: 'メ', r: 'me', word: 'めがね', wr: 'megane', zh: '眼镜', emoji: '👓' },
      { id: 'mo', h: 'も', k: 'モ', r: 'mo', word: 'もも', wr: 'momo', zh: '桃子', emoji: '🍑' },
    ],
  },
  {
    id: 'row_ya',
    name: 'や行',
    romaji: 'ya · yu · yo',
    color: '#9775fa',
    colorDark: '#6741d9',
    colorSoft: '#f3f0ff',
    cols: [
      { id: 'ya', h: 'や', k: 'ヤ', r: 'ya', word: 'やま', wr: 'yama', zh: '大山', emoji: '⛰️' },
      null,
      { id: 'yu', h: 'ゆ', k: 'ユ', r: 'yu', word: 'ゆき', wr: 'yuki', zh: '雪花', emoji: '❄️' },
      null,
      { id: 'yo', h: 'よ', k: 'ヨ', r: 'yo', word: 'よる', wr: 'yoru', zh: '夜晚', emoji: '🌃' },
    ],
  },
  {
    id: 'row_ra',
    name: 'ら行',
    romaji: 'ra · ri · ru · re · ro',
    color: '#cc5de8',
    colorDark: '#9c36b5',
    colorSoft: '#f8f0fc',
    cols: [
      { id: 'ra', h: 'ら', k: 'ラ', r: 'ra', word: 'らっぱ', wr: 'rappa', zh: '小喇叭', emoji: '🎺' },
      { id: 'ri', h: 'り', k: 'リ', r: 'ri', word: 'りんご', wr: 'ringo', zh: '苹果', emoji: '🍎' },
      { id: 'ru', h: 'る', k: 'ル', r: 'ru', word: 'るーぺ', wr: 'ruupe', zh: '放大镜', emoji: '🔍' },
      { id: 're', h: 'れ', k: 'レ', r: 're', word: 'れもん', wr: 'remon', zh: '柠檬', emoji: '🍋' },
      { id: 'ro', h: 'ろ', k: 'ロ', r: 'ro', word: 'ろけっと', wr: 'roketto', zh: '小火箭', emoji: '🚀' },
    ],
  },
  {
    id: 'row_wa',
    name: 'わ行',
    romaji: 'wa · wo · n',
    color: '#ff6b6b',
    colorDark: '#c92a2a',
    colorSoft: '#fff5f5',
    cols: [
      { id: 'wa', h: 'わ', k: 'ワ', r: 'wa', word: 'わに', wr: 'wani', zh: '小鳄鱼', emoji: '🐊' },
      null,
      { id: 'wo', h: 'を', k: 'ヲ', r: 'wo', word: 'ほんを よむ', wr: 'hon o yomu', zh: '读书（助词を）', emoji: '📖' },
      null,
      { id: 'n',  h: 'ん', k: 'ン', r: 'n',  word: 'みかん', wr: 'mikan', zh: '橘子（词尾ん）', emoji: '🍊' },
    ],
  },
];

export const ALL_KANA = KANA_ROWS.flatMap(row =>
  row.cols
    .filter(Boolean)
    .map(item => ({
      ...item,
      rowId: row.id,
      rowName: row.name,
      color: row.color,
      colorDark: row.colorDark,
      colorSoft: row.colorSoft,
    }))
);

export const KANA_BY_ID = Object.fromEntries(ALL_KANA.map(k => [k.id, k]));
