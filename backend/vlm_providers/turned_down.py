"""Request settings a model does not take, learned from its own answer.

Services drop settings from one model to the next: temperature on Claude 5 and
on OpenAI's reasoning models, max_tokens there in favour of
max_completion_tokens, the effort or thinking level on models that have none.
A list of model names is wrong again with the next release. So the program
sends the setting, and when the service answers 400 and names it, asks again
at once without it. Once that worked, it holds until the program closes, for
the value that was turned down: a temperature that was too high can be put right.
"""

from __future__ import annotations

import re
from typing import Any, Dict, FrozenSet, Mapping, Tuple

ModelKey = Tuple[str, str]  # address asked, model name
Mark = Tuple[str, str]  # setting, the value that was turned down ("" = any value)

_left_out: Dict[ModelKey, FrozenSet[Mark]] = {}


def known(model: ModelKey) -> FrozenSet[Mark]:
    """What this model is known not to take."""
    return _left_out.get(model, frozenset())


def remember(model: ModelKey, marks: FrozenSet[Mark]) -> None:
    # Added to what is known: another request may have learned more meanwhile.
    _left_out[model] = known(model) | marks


def named(sent: Mapping[str, Any], spoken: Mapping[str, Tuple[str, ...]], answer: str) -> FrozenSet[str]:
    """Which of the settings sent the answer to a bad request talks about.

    ``spoken`` gives, per setting, the words services use for it, letters only
    ("thinking level", "thinking_level" and "thinkingLevel" are all "thinkinglevel").
    """
    said = re.sub(r"[^a-z]", "", answer.lower())
    return frozenset(name for name in sent if any(word in said for word in spoken.get(name, ())))


def forget_all() -> None:
    """For tests."""
    _left_out.clear()
