"""POST /images/closest: the pictures closest to a few typed words, best first.

The Gallery's search box is exact. This is what it shows after the last exact
result: every picture that has all the words by itself, in its tags or in its
prompt, then the ones that have some of them (services/closest_search.py). What
the words ask not to have ("without glasses") is on none of them.

Registers on the shared ``router`` of routers/images.py (import the facade,
not this module).
"""

from collections import Counter
from typing import Any, Dict, List, Optional

from fastapi import Depends
from pydantic import BaseModel, Field

import database as db
from routers.images import SelectionIdsRequest, get_image_service, router
from routers.images_parts.export import _filter_payload_kwargs
from services import closest_search
from services.image_service import ImageService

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
    nearest: bool = Field(
        description="True: nothing in the library is called that. `tags` are the nearest there are, "
        "and their pictures do not count as matches."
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


@router.post(
    "/images/closest",
    response_model=ClosestResponse,
    summary="The pictures closest to a few words",
)
def find_closest_images(
    request: ClosestRequest,
    service: ImageService = Depends(get_image_service),
) -> ClosestResponse:
    """Rank the pictures the filters allow by the typed words, without any model."""
    everywhere = _not_shown_yet(service, request, **_ANY_SOURCE)
    found = closest_search.rank(request.words, everywhere, partly=len(everywhere))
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
            )
            for w in found.words
        ],
        left_out=found.left_out,
    )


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
