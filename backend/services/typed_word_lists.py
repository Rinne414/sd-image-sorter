"""The words a typed search uses to ask, to join things and to say "not".

Only data: ``typed_words`` reads a search with it. The Chinese and Japanese words
are written the way ``everyday_names.fold`` writes them (simplified characters,
so 無し is 无し here and 係 is 系); a test fails for one that is not.
"""

from __future__ import annotations

from typing import Dict, FrozenSet, Tuple

# What a word does in a sentence. Things themselves have no entry here.
NOT = "not"  # the next thing must not be there: without, 没有
NOT_EITHER_SIDE = "not either side"  # the same; at the end it means the one before
NOT_BEFORE = "not before"  # the thing before must not be there: なし, 以外
NONE_OF_THEM = "none of them"  # nothing before in this clause: 耳环项链手套都不要
AND = "and"
OR = "or"
LIST = "list"  # 、 which joins the things of a Chinese list
LIKE = "like"  # an example of the thing before: no pets like cats
BREAK = "break"  # something new begins: with, but, 穿着


# --------------------------------------------------------------------- English

# Never part of a tag's name: left out before two words are looked at as one.
ARTICLES = frozenset("a an the my your our his her their its s".split())
# "blue colored hat" is a blue hat, "colored skin" is not.
COLOURS = frozenset(
    "red blue green yellow orange purple pink black white brown grey gray silver gold golden "
    "blonde blond aqua cyan teal turquoise beige cream violet lavender magenta crimson scarlet "
    "navy maroon tan light dark".split()
)
ENGLISH_MARKS: Dict[str, str] = {
    **dict.fromkeys(
        (
            "not without w/o w/out never minus neither none nothing except excepting excluding "
            "exclude excludes lack lacking lacks skip avoid omit remove hate dislike "
            "witout withot withut wihout wthout withuot wihtout withouth whitout"
        ).split(),
        NOT,
    ),
    "no": NOT_EITHER_SIDE,
    **dict.fromkeys(("excluded", "omitted"), NOT_BEFORE),
    **dict.fromkeys(("or", "nor", "/"), OR),
    "like": LIKE,
    "and": AND,
    **dict.fromkeys(
        "with but has have having wear wears wearing in on at while then just only instead".split(),
        BREAK,
    ),
}
# "not holding a bow" is about the bow.
HANDLING = frozenset(
    "holding carrying showing having featuring containing including using adding drawing "
    "hold carry have feature contain include add draw generate display 拿着 抱着 举着 背着 牵着 握着 手持 "
    "带着 戴着 穿着 坐 站 躺 趴 跪 蹲 靠 骑".split()
)
NO_ONE = ["no", "one"]
# Anybody at all: these mean every picture with somebody on it.
PEOPLE: FrozenSet[str] = frozenset(
    "people person persons human humans anyone anybody somebody someone "
    "人 人类 人物 人影 人间 路人 行人 任何人 其他人 别人 别的人 旁人 有人 谁".split()
)
PICTURE = frozenset(
    "picture image pic photo photograph drawing illustration artwork art scene shot".split()
)
AFTER_PICTURE = frozenset("of with where that which showing in from".split())
LITTLE_WORDS = frozenset(
    (
        "w w/ i me we us you he him she hers it they them who whom whose which what how why when where "
        "while am is are was were be been being do does did have has had having can could will "
        "would should may might must let lets d ll m re ve t "
        "of in on at to for from by with into onto upon over under through around near beside "
        "against across along toward towards up down out off above below next between "
        "and or but nor if then than as like so too very really quite just only also such much "
        "many few lot lots several various more most less least any some every each all this "
        "that these those there here else ones stuff thing things yes ok okay "
        "one two three four five six seven eight nine ten first second "
        "someone somebody something anyone anybody anything everyone everything person character "
        "characters find show shows showing shown give gets get got getting see sees seen look "
        "looks looking want wants need needs please search make makes made making put puts "
        "putting use uses used using done doing go goes going come comes coming "
        "wear wears wearing worn dressed filled full covered instead thank thanks expression "
        "nice pretty beautiful cute cool good great best lovely amazing awesome perfect "
        "big small little large huge tiny anime style color colour "
        "pictures images pics photos photographs drawings illustrations artworks scenes"
    ).split()
)


# --------------------------------------------------------- Chinese and Japanese

# A colour by itself is no tag, it is a word in many: blue_eyes, blue_skirt.
COLOUR_WORDS: Dict[str, Tuple[str, ...]] = {
    word: tuple(english.split())
    for english, words in {
        "red": "红 红色 赤 赤い 赤色 レッド 鲜红 鲜红色 深红 深红色 暗红 暗红色 酒红 酒红色 "
        "血红 血红色 绯红 绯红色 枣红 枣红色 紫红 紫红色 真っ赤な",
        "pink": "粉 粉色 粉红 粉红色 桃红 桃红色 玫红 玫红色 玫瑰红 樱粉 樱粉色 桃色 桜色 ピンク ピンク色",
        "blue": "蓝 蓝色 青 青い 青色 天蓝 天蓝色 深蓝 深蓝色 浅蓝 浅蓝色 淡蓝 淡蓝色 湖蓝 湖蓝色 宝蓝 "
        "宝蓝色 藏青 藏青色 海蓝 海蓝色 蔚蓝 蔚蓝色 湛蓝 绀色 ブルー",
        "aqua blue": "水色 水蓝 水蓝色 青绿 青绿色 蓝绿 蓝绿色 湖绿 湖绿色",
        "green": "绿 绿色 緑 緑色 墨绿 墨绿色 深绿 深绿色 浅绿 浅绿色 翠绿 翠绿色 草绿 草绿色 碧绿 "
        "碧绿色 嫩绿 嫩绿色 グリーン",
        "yellow": "黄 黄色 黄色い 淡黄 淡黄色 浅黄 浅黄色 鹅黄 鹅黄色 明黄 明黄色 イエロー",
        "orange": "橙 橙色 橘 橘色 桔色 橙红 橙红色 橘红 橘红色 橘黄 橘黄色 オレンジ色",
        "purple": "紫 紫色 淡紫 淡紫色 浅紫 浅紫色 深紫 深紫色 粉紫 粉紫色 パープル",
        "brown": "棕 棕色 褐 褐色 啡色 咖啡色 茶色 茶色い 深棕 深棕色 浅棕 浅棕色 栗色 ブラウン",
        "black": "黑 黑色 黒 黒い 黒色 漆黑 乌黑 纯黑 纯黑色 真っ黒な ブラック",
        "white": "白 白色 白い 雪白 雪白色 纯白 纯白色 洁白 米白 米白色 乳白 乳白色 真っ白な ホワイト",
        "grey": "灰 灰色 深灰 深灰色 浅灰 浅灰色 银灰 银灰色 鼠色 グレー",
        "silver grey white": "银 银色 银白 银白色 シルバー",
        "blonde gold golden yellow": "金 金色 金黄 金黄色 ゴールド",
        "beige": "米色 米黄 米黄色 ベージュ",
        "multicolored rainbow colorful": "彩色 彩虹色 七彩 五颜六色 多彩 多色 虹色 カラフル",
        "transparent see-through": "透明 半透明",
    }.items()
    for word in words.split()
}
# The same for parts of the body and the like: long_hair, closed_eyes.
PART_WORDS: Dict[str, str] = {
    word: english
    for english, words in {
        "face": "脸 脸部 面部 脸蛋 脸庞 顔",
        "hand": "手 双手 手部 両手",
        "finger": "手指 指",
        "arm": "手臂 胳膊 双臂 腕 両腕",
        "eyes": "眼睛 眼 双眼 眼眸 眸 眸子 目 両目 瞳",
        "pupils": "瞳孔",
        "eyebrows": "眉毛 眉",
        "hair": "头发 发 頭髪 髪 髪の毛 秀发 发丝 毛发",
        "mouth": "嘴 嘴巴 口 口部",
        "lips": "嘴唇 唇",
        "head": "头 头部 頭 脑袋",
        "ears": "耳朵 耳 耳部",
        "neck": "脖子 颈 颈部 脖颈 首",
        "shoulders": "肩 肩膀 双肩",
        "waist": "腰 腰部 腰间",
        "leg": "小腿",
        "ass": "臀 臀部",
        "skin": "皮肤 肌肤 肌",
        "nails": "指甲",
        "body": "身体 体",
        "light": "光 光线",
        "panties": "内裤",
    }.items()
    for word in words.split()
}
# The same behind a colour only: 红衣, 黑裤.
COLOURED_WORDS: Dict[str, str] = {
    word: english
    for english, words in {
        "clothes": "衣 服饰 衣裳 洋服",
        "footwear": "鞋 鞋子 靴",
        "pants": "裤",
    }.items()
    for word in words.split()
}
# No tag says "red clothes": every piece has one of its own, red_dress or red_jacket.
PIECES: Dict[str, Tuple[str, ...]] = {
    kind: tuple(pieces.split())
    for kind, pieces in {
        "clothes": "dress shirt jacket skirt coat kimono sweater hoodie cardigan vest pants shorts "
        "serafuku leotard bodysuit suit robe cloak cape capelet hanfu hakama tank_top sweater_vest "
        "camisole tunic nightgown pajamas track_suit jumpsuit overalls romper raincoat haori yukata "
        "poncho tabard tube_top corset undershirt",
        "underwear": "panties bra male_underwear sports_bra",
        "swimsuit": "bikini one-piece_swimsuit slingshot_swimsuit male_swimwear swim_trunks",
    }.items()
}
# Pink twintails are pink_hair and twintails, red high heels red_footwear and high_heels: what
# the thing is has tags in that colour. By the tag, or by its last word when that says
# something else than what it is: wedding_dress is a dress without being told.
KIND_OF: Dict[str, str] = {
    tag: kind
    for kind, tags in {
        "hair": "twintails ponytail braid braids bangs ahoge sidelocks hair_bun double_bun hime_cut "
        "bob_cut pixie_cut",
        "footwear": "heels boots sneakers loafers sandals slippers shoes geta janes",
        "dress": "gown qipao",
        "clothes": "uniform maid costume",
    }.items()
    for tag in tags.split()
}
# Only of these does the last word of a tag say what the thing is: a tulip_hat is a hat, but
# hoshino_ai no ai. Not where one of the words below stands before it: a mobile_suit is worn
# by nobody, armpit_hair is no hair of the head, hair_between_eyes are no eyes.
KINDS_IN_COLOUR = frozenset(
    "hair eyes clothes footwear underwear swimsuit dress shirt jacket skirt coat kimono sweater "
    "hoodie cardigan vest pants shorts serafuku leotard bodysuit suit robe cloak cape capelet "
    "hakama tunic pajamas apron panties bra bikini legwear gloves socks thighhighs pantyhose "
    "leggings hat helmet hood hairband headband mask veil bow bowtie ribbon necktie neckerchief "
    "ascot scarf belt choker collar bag umbrella armor sleeves tail wings horns nails flower rose "
    "butterfly background".split()
)
NOT_OF_THE_KIND = frozenset(
    "mobile fairy no arm armpit body chest facial leg navel pubic "
    "in on over under between through with behind by from of and".split()
)
# What such a kind is called behind a colour, where the everyday names have none for it.
KIND_NAMES = {"hair": "头发", "footwear": "鞋子"}

_NOT_BEFORE_A_THING = (
    "没 不 无 未 别 非 勿 唔 不是 不含 不含有 不包含 不包括 不带 不会 不会有 不能 不能有 不可以有 "
    "不许 不许有 不准 不准有 不得 不得有 不该 不该有 不应该 不应该有 不想 不想有 不存在 别是 别要 "
    "别有 别放 别给 别让 别出现 并非 并没有 并不是 而不是 而非 毫无 缺少 避免 避开 拒绝 屏蔽 过滤 "
    "过滤掉 忽略 隐藏 除了 除开 除咗 除左 唔系 唔想 唔想有 唔含 冇得 "
    "看不到 看不见 看不清 见不到 没看到 没看见 没拍到 没露 没露出 不露 不露出 没出现 不出现 不会出现 "
    "睇唔到 睇唔见 见唔到"
).split()
_NOT_ON_EITHER_SIDE = (
    "没有 不要 不需要 不必 不用 不想要 不想看 不想看到 不想看见 不想见到 不喜欢 不爱 讨厌 去掉 去除 除去 "
    "拿掉 删掉 删除 排除 排除掉 剔除 禁止 唔要 唔好 唔好有 唔想要 唔想见 唔想见到 唔想睇 唔想睇到 "
    "唔使 唔钟意 冇 筛掉 滤掉 剔掉 除掉 扔掉 跳过 略过 pass掉"
).split()
_NONE_OF_THEM = (
    "都不要 全都不要 全部不要 通通不要 统统不要 都不需要 都不想要 都别要 都去掉 都唔要 都唔好 全部唔要"
).split()
_NOT_AFTER_A_THING = (
    "以外 以外で 以外は 以外に 以外なら 之外 除外 就算了 算了 就免了 免了 不行 "
    "ない 无い なし 无し ナシ なく なくて なしで 无しで ていない てない いない いなくて がない がいない "
    "のない のいない もない もいない もなし はない はいない はなし ではない じゃない でない ではなく "
    "じゃなく じゃなくて ではなくて いらない 要らない はいらない は要らない もいらない も要らない "
    "いらん 要らん はいらん もいらん いらね いらねえ はいらねえ はやだ はいやだ "
    "を除く 除く を除いて は除いて 除いて を除いた 除いた は除外 は不要 は禁止 抜き 抜きで は嫌い 嫌い は嫌 が嫌 のは嫌 嫌だ は嫌だ ないで "
    "は苦手 苦手 は避けて を避けて 避けて は外して を外して は消して を消して はやめて NG はNG くない "
    "见えない が见えない 见えてない 见えていない 映ってない 映っていない 写ってない 写っていない "
    "ません ありません がありません はありません もありません ではありません じゃありません いません がいません "
    "はいません もいません ていません いりません はいりません 要りません は要りません 见えません が见えません "
    "欲しくない は欲しくない が欲しくない ほしくない はほしくない をかぶらない かぶらない は必要ない 必要ない "
    "表示しない を表示しない は表示しない 着用しない を着用しない 登场しない が登场しない 使用しない を使用しない"
).split()
# 帽子は描いてない: here 描いて does not mean the picture of somebody who draws.
_NOT_AFTER_A_THING += [
    f"{particle}{shown}{ending}"
    for shown in "描いて 描かれて 写って 映って 入って 出て 出てきて 付いて ついて".split()
    for particle in "はがも"
    for ending in ("ない", "いない")
]
_NOT_AFTER_A_THING += ["つけてない", "つけていない"]
_NOT_AFTER_A_THING += "は出てこない が出てこない 出てこない".split()
# The same before a noun: 眼鏡なしの女の子.
_NOT_AFTER_A_THING += [f"{word}の" for word in _NOT_AFTER_A_THING]
_AND = "以及 还有 加上 外加 连同 同埋 とか".split()
_OR = "或者 或是".split()
_BREAK = (
    "但是 但系 可是 不过 而是 只有 只要 只是 并且 而且 然后 同时 "
    "穿着 穿了 身穿 戴着 戴了 带着 头戴 别着 别了 别上 有着 带有 长着 留着 梳着 扎着 戴住 着住 换成 改成 保留 留下"
).split()

# Words that only ask or say little. Longer names win over them, so 两个女孩
# (2girls) and 不知火舞 stay whole.
_CHINESE_LITTLE = (
    "帮我找 帮我 给我 找一张 找一下 找一些 找张 找下 找出 找到 寻找 搜索 我想找 我想要 我想看 我想 "
    "我要找 我要 想要 想找 想看 有什么 哪张 那张 这张 那种 这种 那个 这个 那些 这些 "
    "帮我揾 揾张 想揾 想睇 嗰啲 嗰种 嗰个 呢啲 呢个 一啲 有啲 佢哋 唔该 唔该晒 多谢 "
    "谢谢 麻烦 麻烦找 最好 最好是 拜托 感谢 请问 可以 的话 就好 就行 即可 之类 等等 必须 一定 "
    "图片 图像 照片 相片 画面 插画 插图 作品 动漫 二次元 表情 神情 角色 主角 配角 人物角色 "
    "一些 三个 四张 许多 很多 好多 大量 各种 多个 任何 什么 半点 一点 "
    "正在 一边 一脸 最后 或许 全是 都是 非常 特别 超级 十分 有点 看到 看见 见到 出现 包含 包括 需要 "
    "有些 比较 看起来 看上去 似乎 好像 像是 一样 似的 感觉 样子 模样 自己 她们 他们 "
    "特别的 开满 满是 布满 充满 里面 入面 上面 下面 旁边 身边 周围 前面 后面 中间 之间 相间 "
    "手里 手中 手上 身上 头上 脸上 脚上 腿上 背上 肩上 腰上 胸前 脖子上 怀里 怀中 嘴里 "
    "可爱 超可爱 好可爱 漂亮 好看 美丽 好美 帅气 唯美 精美 精致 绝美"
).split()
_CHINESE_LITTLE += [
    number + measure
    for number in "一两几半"
    for measure in "张幅个位名只条件把朵片根丝颗辆本座棵头匹群堆滴块支枝双对副顶杯瓶台架艘扇盏束株串排套间栋"
]
# They hold a 不, 没, 无 or 别 and do not say that something is missing.
_NO_NEGATION = (
    "有没有 有冇 有无 是不是 系唔系 系咪 要不要 能不能 可不可以 可唔可以 会不会 好不好 好唔好 得唔得 "
    "戴没戴 不同 不一样 不少 不错 不停 不断 不太 不止 不只 不仅 不仅仅 不但 不光 不单 不管 不论 不得不 "
    "不知不觉 不由自主 不经意 不小心 不可思议 无论 无比 无数 无尽 无边 无边无际 无垠 无所谓 "
    "无意间 无意中 不夜城 别的 别人 别的人 别样 别致 特别 分别 区别 差别 级别 个别 类别 性别 除非 非常 没关系 没问题 "
    "没事 差不多 说不定 了不起 对不起 忍不住 "
    "もったいない 少ない 危ない はかない 儚い さりげない たまらない 仕方ない 何气ない "
    "限りない とんでもない かけがえのない しかない しかいない 间违いない 知らない"
).split()
_JAPANESE_LITTLE = (
    "画像 写真 イラスト みたいな ください 下さい 探して 见せて 欲しい ほしい が欲しい がほしい 见たい が见たい "
    "お愿いします お愿い している しています してる あり 有り ありで だけ "
    "かぶる かぶった かぶって 被った 被って かけた かけて 挂けた 挂けて つけた つけて "
    "付けた 付けて はいた はいて 履いた 履いて 着た 着て "
    "可爱い 可爱らしい 美しい 绮丽 绮丽な きれい きれいな 素敌 素敌な すてきな 格好いい"
).split()

# Every one of these is passed over when a run without spaces is cut; most do nothing else.
CJK_MARKS: Dict[str, str] = {
    **dict.fromkeys((*_CHINESE_LITTLE, *_NO_NEGATION, *_JAPANESE_LITTLE), ""),
    **dict.fromkeys(_NOT_BEFORE_A_THING, NOT),
    **dict.fromkeys(_NOT_ON_EITHER_SIDE, NOT_EITHER_SIDE),
    **dict.fromkeys(_NOT_AFTER_A_THING, NOT_BEFORE),
    **dict.fromkeys(_NONE_OF_THEM, NONE_OF_THEM),
    **dict.fromkeys(_AND, AND),
    **dict.fromkeys(_OR, OR),
    **dict.fromkeys(_BREAK, BREAK),
}
CJK_MARKS = {word.lower(): mark for word, mark in CJK_MARKS.items()}

# The same for single characters in what no list knows.
REST_MARKS: Dict[str, str] = {
    **dict.fromkeys("和与跟及", AND),
    "、": LIST,
    "或": OR,
    **dict.fromkeys("但而", BREAK),
}
# Between two known names; inside a word they are something else (不同, 同时).
AND_BY_ITSELF = frozenset("と や も にも 同".split())
# At the end of a run these may be about what comes after the space: 女孩没有 眼镜.
MAY_START_ANEW = frozenset(("没有", "冇"))

HIRAGANA = "".join(chr(code) for code in range(0x3041, 0x3097))
# A word no list knows does not begin or end with one of these: Chinese function
# characters and Japanese kana endings and particles.
JOINERS = (
    "的地得了着过在和与跟及或是有很被把给从向对让也都还又就才正这那里上下中个只一两三几张边但而"
    "我你她他它们谁请再更最先而且若如果并尚仍却均、嘅啲嗰喺咗系佢哋咁嚟俾揾睇呀吧呢吗啊喇啦咯啰住"
    + HIRAGANA
)
# Left over behind a name they say nothing: 双人图, 动漫感.
SUFFIXES = frozenset("图样款类种方感版式系絵画")
# What somebody does with a thing: between 没 and the thing, or between the thing and ない.
VERBS = (
    "戴穿带拿有留长放要用画加给让出见会能想看到含露抱举背握牵扎披挂贴摆配套持涂绑"
    "着付履被映写入描使载乘乗居欲"
)
