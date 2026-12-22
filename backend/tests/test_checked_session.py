"""A wrong answer of the graphics card never decides whether a picture gets covered."""

import numpy as np
import pytest

from checked_session import CheckedSession

GOOD = [np.array([[0.9, 0.1]], dtype=np.float32), np.ones((1, 2, 2), dtype=np.float32)]


class _Session:
    def __init__(self, *answers):
        self.answers = list(answers)
        self.runs = 0

    def run(self, _names, _feeds):
        answer = self.answers[min(self.runs, len(self.answers) - 1)]
        self.runs += 1
        return answer

    def get_inputs(self):
        return ["input"]


def _never():
    raise AssertionError("the processor was not needed")


def test_two_equal_answers_are_taken():
    card = _Session(GOOD)
    assert CheckedSession(card, _never).run(None, {}) is GOOD
    assert card.runs == 2


def test_rounding_is_no_difference():
    near = [part + 0.001 for part in GOOD]
    assert CheckedSession(_Session(GOOD, near), _never).run(None, {}) is GOOD


@pytest.mark.parametrize(
    "spoiled",
    [
        [np.array([[0.5, 0.5]], dtype=np.float32), GOOD[1]],
        [np.array([[np.nan, 0.1]], dtype=np.float32), GOOD[1]],
        [GOOD[0], np.zeros((1, 2, 2), dtype=np.float32)],
        [GOOD[0]],
    ],
)
@pytest.mark.parametrize("spoiled_first", [True, False])
def test_a_spoiled_answer_goes_to_the_processor(spoiled, spoiled_first):
    answers = (spoiled, GOOD) if spoiled_first else (GOOD, spoiled)
    right = [part.copy() for part in GOOD]
    opened = []

    def on_processor():
        opened.append(_Session(right))
        return opened[-1]

    checked = CheckedSession(_Session(*answers, *answers), on_processor)
    assert checked.run(None, {}) is right
    checked._session.runs = 0
    assert checked.run(None, {}) is right
    assert len(opened) == 1, "the processor's session is opened once and kept"


def test_the_rest_of_the_session_is_passed_through():
    assert CheckedSession(_Session(GOOD), _never).get_inputs() == ["input"]
