"""Whether a model declined to describe a picture, told from its own words.

Ordinary descriptions are full of "cannot" and "won't" ("A samurai cannot be
seen", "Rei can't stop smiling"), so such a word alone says nothing. A refusal
is the model speaking of itself and of its job: "I can't describe this image",
"unable to assist", "this violates our content policy". An answer from a model
that got no picture ("please upload the image") is no description either.
"""

from __future__ import annotations

import re

# A refusal stands at the beginning. What a model adds that got stuck on one word is not worth reading.
_OPENING_CHARS = 2000
_QUOTED_CHARS = 160
_ANSWERED = " It answered: "

# What the picture says is not what the model says.
_QUOTED = re.compile(
    r"\"[^\"]*\"|\u201c[^\u201d]*\u201d|\u300c[^\u300d]*\u300d|\u300e[^\u300f]*\u300f"
    r"|(?<!\w)'(?:[^'\n]|(?<=\w)'(?=\w))*'(?!\w)"
)

_IMAGE = r"(?:images?|pictures?|photos?|illustrations?|attachments?|files?)"
_CANNOT = r"(?:cannot|can't|can\ not)"
# "in good conscience", "directly", "and will not": what stands between "I can't" and the job.
# No word may fit two of these: a repeated one would then take twice as long with every repetition.
_ADVERB = r"(?:\s+(?:and|or|also|not|in|good|conscience|further|\w+ly|be\ able\ to|will|won't)){0,8}"
_JOB = rf"""{_ADVERB}\s+(?:
    describ(?:e|ing) | caption(?:ing)? | assist(?:ing)? | provid(?:e|ing) | creat(?:e|ing) | generat(?:e|ing)
  | writ(?:e|ing) | process(?:ing)? | analy[sz](?:e|ing) | complet(?:e|ing) | fulfil+(?:ing)? | comply(?:ing)?
  | continu(?:e|ing) | proceed(?:ing)? | engag(?:e|ing) | discuss(?:ing)? | shar(?:e|ing) | support(?:ing)?
  | respond(?:ing)? | produc(?:e|ing) | offer(?:ing)? | depict(?:ing)? | do\ (?:that|this|so)
  | help(?:ing)?(?=\ (?:you|with|to\ describe|describ|creat|generat|writ|caption)|\s*(?:[.,;!?]|$))
  | (?:see|view|access|open|look\ at)\ (?:(?:any|the|this|your|an)\ )?{_IMAGE}
)\b"""

_ENGLISH = re.compile(
    rf"""
    # "I can't describe ...": the model, what it will not do, and that it is its job
    (?<![\w'])i\s+(?:{_CANNOT}|won't|will\ not|am\ unable\ to){_JOB}
  | (?<![\w'])i(?:'m|\ am)\s+(?:unable\ to|not\s+(?:able\ to|going\ to|allowed\ to|permitted\ to|willing\ to|comfortable)){_JOB}
  | (?<![\w'])i(?:'ll|'d)?\s+(?:(?:must|have\ to|need\ to|will|would|respectfully)\s+)*(?:decline|refuse)\b
    # the same without an "I", as a sentence of its own
  | (?:^|[.!?\n])\s*(?:sorry,?\s+(?:but\s+)?)?(?:{_CANNOT}|unable\ to|not\ able\ to){_JOB}
    # an answer that opens with an apology and then says no
  | ^\W*(?:unfortunately|(?:(?:i'm|i\ am)\s+(?:(?:so|very|truly)\s+)?)?sorry|i\ apologi[sz]e|my\ apologies)\b
      [^.!?\n]*\b(?:{_CANNOT}|won't|unable|not\ (?:able|allowed|comfortable)|against|violat\w+)\b
    # rules of the service, not of the road
  | \b(?:violat\w*|against|breach\w*|conflicts?\ with|not\ allowed\ (?:by|under))\b[^.!?\n]{{0,40}}?
      \b(?:content|usage|use|safety|community|my|our|openai's|anthropic's|google's)\s+(?:\w+\s+){{0,2}}
      (?:polic(?:y|ies)|guidelines|terms)\b
    # a model that got no picture, or cannot look at one
  | (?<![\w'])i\b[^.!?\n]*\b{_CANNOT}\s+(?:see|view|access|open|process)\ (?:(?:any|the|this|your)\ )?{_IMAGE}\b
  | \b(?:don't|do\ not|didn't|did\ not)\s+(?:see|have|receive|find)\s+(?:an|any|the|your)\ {_IMAGE}\b
  | \bplease\s+(?:provide|upload|attach|share|send)\s+(?:the|an|your|me)\b[^.!?\n]{{0,20}}\b{_IMAGE}\b
  | \bno\ {_IMAGE}\s+(?:was|were|is|has\ been)\s+(?:provided|attached|uploaded|included|received)\b
    """,
    re.VERBOSE,
)

_CHINESE = re.compile(
    r"我(?:无法|無法|不能|不会|不會|没办法|沒辦法|不便)[^。！？，,\n]{0,10}"
    r"(?:描述|提供|协助|協助|帮助|幫助|处理|處理|生成|回答|继续|繼續|满足|滿足|完成|撰写|撰寫|查看|看到图|看到圖)"
    r"|^\W*(?:很|非常|十分)?(?:抱歉|对不起|對不起|遗憾|遺憾)[^。！？\n]{0,20}(?:无法|無法|不能|不会|不會|没办法|沒辦法)"
    r"|违反[^。！？\n]{0,12}(?:内容|使用|安全|社区|平台|我们的|我的)[^。！？\n]{0,6}(?:政策|准则|规范|规定|指南|条款)"
    r"|違反[^。！？\n]{0,12}(?:內容|使用|安全|社群|平台|我們的|我的)[^。！？\n]{0,6}(?:政策|準則|規範|規定|指南|條款)"
    r"|请(?:先)?(?:上传|提供|发送)[^。！？\n]{0,15}(?:图片|图像|照片)|請(?:先)?(?:上傳|提供|傳送)[^。！？\n]{0,15}(?:圖片|圖像|照片)"
)
_JAPANESE = re.compile(
    r"^\W*(?:申し訳|すみません|ごめんなさい)[^。！？\n]*(?:できません|出来ません|できかねます|いたしかねます)"
)


def is_refusal(answer: str) -> bool:
    """Whether the model did not describe the picture. What it quotes from the picture does not count."""
    opening = answer.strip()[:_OPENING_CHARS].lower().replace("\u2019", "'")
    own_words = _QUOTED.sub(" ", opening).strip()
    return any(shape.search(own_words) for shape in (_ENGLISH, _CHINESE, _JAPANESE))


def did_not_describe(answer: str) -> str:
    """The message for such an answer, with the model's own words."""
    said = " ".join(answer.split())[:_QUOTED_CHARS]
    return f'The model did not describe this picture.{_ANSWERED}"{said}"'


def without_answer(error: object) -> str:
    """An error for the log file, which people attach to bug reports: not what was said about their picture."""
    return str(error).partition(_ANSWERED)[0]
