"""POST /images/closest: the pictures closest to a few typed words, best first.

The Gallery's search box is exact. This is what it shows after the last exact
result: every picture that has all the words by itself, in its tags or in its
prompt, then the ones that have some of them (services/closest_search.py). What
the words ask not to have ("without glasses") is on none of them. With the
optional model that looks at the pictures (services/sight.py) those that show
what was typed come up too; a search starts it on the pictures it has not seen.

Registers on the shared ``router`` of routers/images.py (import the facade,
not this module).
"""

from collections import Counter
from typing import Any, Dict, List, Literal, Optional

from fastapi import Depends
from pydantic import BaseModel, Field

import database as db
from routers.images import SelectionIdsRequest, get_image_service, router
from routers.images_parts.export import _filter_payload_kwargs
from services import closest_search, sight
from services.image_service import ImageService
from services.sight_index import get_sight_index

# The source tabs above the Gallery choose the source: each shows its own number.
_ANY_SOURCE = {"generators": None, "exclude_generators": None}
# Below the number of values SQLite takes in one statement.
_COUNTED_AT_ONCE = 5000


class ClosestRequest(BaseModel):
    words: str = Field(
        max_length=50_000,
        description="What was typed, in any language; a whole prompt works too.",
    )
    filters: SelectionIdsRequest = Field(
        default_factory=SelectionIdsRequest,
        description="The gallery filters the pictures must meet, without the typed words.",
    )
    shown: Optional[SelectionIdsRequest] = Field(
        default=None,
        description="Leave out the pictures these gallery filters find: they are on the page already.",
    )
    offset: int = Field(default=0, ge=0)
    limit: int = Field(default=60, ge=1, le=500, description="Rows in `images`.")


class ClosestWord(BaseModel):
    word: str = Field(description="One thing asked for, as typed.")
    without: bool = Field(description="True: asked not to be on the picture.")
    tags: List[str] = Field(
        description="The library's tags it was read as, surest first."
    )
    pictures: int = Field(description="Pictures of the whole program that have it.")
    known: bool = Field(
        description="False: a Chinese or Japanese word that no word list and no prompt has."
    )
    either: bool = Field(
        default=False,
        description='True for the glasses of "hat or glasses": a picture with this word '
        "or with the one before it is enough.",
    )
    nearest: bool = Field(
        description="True: nothing in the library is called that. `tags` are the nearest there are, "
        "and their pictures do not count as matches."
    )


class Looking(BaseModel):
    """The optional model that looks at the pictures themselves."""

    installed: bool = Field(description="False: the model is not downloaded.")
    download_mb: int = Field(description="How big the download is.")
    waiting: int = Field(
        description="Pictures of the open library it has not looked at yet (0 without the model)."
    )
    state: Literal["idle", "running", "waiting", "paused", "stopped"] = Field(
        description="What it does now. `waiting`: it lets something the user started go first. "
        "`stopped`: the model failed."
    )


class LookingInSearch(Looking):
    took_part: bool = Field(
        description="True: this order also comes from what the pictures show."
    )


class ClosestResponse(BaseModel):
    images: List[Dict[str, Any]] = Field(description="Rows as in GET /api/images.")
    image_ids: List[int] = Field(description="Every picture found, best first.")
    complete: int = Field(
        description="How many of `image_ids`, counted from the first, have every word that any picture has."
    )
    complete_by_generator: Dict[str, int] = Field(
        description="Pictures that have every word, by generator, whatever generators the filters ask for."
    )
    words: List[ClosestWord]
    left_out: int = Field(
        description="Words at the end of a very long text that were not looked at."
    )
    looking: LookingInSearch


@router.post(
    "/images/closest",
    response_model=ClosestResponse,
    summary="The pictures closest to a few words",
)
def find_closest_images(
    request: ClosestRequest,
    service: ImageService = Depends(get_image_service),
) -> ClosestResponse:
    """Rank the pictures the filters allow by the typed words."""
    everywhere = _not_shown_yet(service, request, **_ANY_SOURCE)
    found = closest_search.rank(
        request.words,
        everywhere,
        partly=len(everywhere),
        look=sight.look,
        nobody=sight.nobody,
    )
    complete, partly = found.ids[: found.complete], found.ids[found.complete :]
    every_source = complete
    if request.filters.generators or request.filters.excludeGenerators:
        here = set(_not_shown_yet(service, request))
        complete = [image_id for image_id in complete if image_id in here]
        partly = [image_id for image_id in partly if image_id in here]
    ids = [*complete, *partly[: closest_search.PARTLY]]
    page = ids[request.offset : request.offset + request.limit]
    rows = {
        row["id"]: row for row in db.get_images(image_ids=page, limit=max(1, len(page)))
    }
    images, _missing = service._filter_and_mark_missing_images(
        [rows[image_id] for image_id in page if image_id in rows]
    )
    gone = set(page) - {row["id"] for row in images}
    return ClosestResponse(
        images=images,
        image_ids=[image_id for image_id in ids if image_id not in gone],
        complete=len(complete) - len(gone.intersection(complete)),
        complete_by_generator=_by_generator(every_source),
        words=[
            ClosestWord(
                word=w.typed,
                without=w.without,
                tags=w.tags,
                pictures=w.pictures,
                known=w.known,
                nearest=w.nearest,
                either=w.either,
            )
            for w in found.words
        ],
        left_out=found.left_out,
        looking=LookingInSearch(took_part=found.looked, **_look_at_the_rest()),
    )


@router.get(
    "/images/closest/looking",
    response_model=Looking,
    summary="How far looking at the pictures is",
)
def get_looking() -> Looking:
    """How many pictures of the open library still have to be looked at, and whether it goes on."""
    return Looking(**get_sight_index().status())


@router.post(
    "/images/closest/looking/pause",
    response_model=Looking,
    summary="Pause looking at the pictures",
)
def pause_looking() -> Looking:
    """It stops after the pictures it is at, until it is told to go on or the program starts anew."""
    get_sight_index().request_pause()
    return get_looking()


@router.post(
    "/images/closest/looking/resume",
    response_model=Looking,
    summary="Go on looking at the pictures",
)
def resume_looking() -> Looking:
    """Go on after a pause, or try again after the model failed."""
    index = get_sight_index()
    if not index.request_resume():
        index.start(again=True)
    return get_looking()


def _look_at_the_rest() -> Dict[str, Any]:
    """How far looking at the pictures is; it starts when there are pictures it has not seen."""
    index = get_sight_index()
    status = index.status()
    if status["waiting"]:
        index.start()
        status["state"] = index.state()
    return status


def _not_shown_yet(
    service: ImageService, request: ClosestRequest, **changes: Any
) -> List[int]:
    """The pictures the filters allow, without those on the page already."""

    def ids(filters: SelectionIdsRequest) -> List[int]:
        return service.every_filtered_id(
            **{**_filter_payload_kwargs(filters), **changes}
        )

    shown = set(ids(request.shown)) if request.shown is not None else set()
    return [image_id for image_id in ids(request.filters) if image_id not in shown]


def _by_generator(image_ids: List[int]) -> Dict[str, int]:
    counts: Counter[str] = Counter()
    for start in range(0, len(image_ids), _COUNTED_AT_ONCE):
        some = image_ids[start : start + _COUNTED_AT_ONCE]
        counts.update(db.get_filtered_generator_counts(image_ids=some))
    return dict(counts)
