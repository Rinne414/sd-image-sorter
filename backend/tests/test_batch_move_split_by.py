"""B3-②: batch-move split_by subfolder helpers + request validation."""
from __future__ import annotations

from pathlib import Path

import pytest
from pydantic import ValidationError

from services.sorting.batch_move import BatchMoveMixin
from services.sorting_models import BatchMoveRequest


def test_sanitize_split_folder_name_strips_unsafe_and_extensions():
    assert BatchMoveMixin._sanitize_split_folder_name('webui') == 'webui'
    assert BatchMoveMixin._sanitize_split_folder_name('foo/bar:baz') == 'foo_bar_baz'
    assert BatchMoveMixin._sanitize_split_folder_name('model.safetensors') == 'model'
    assert BatchMoveMixin._sanitize_split_folder_name('   ') == 'unknown'
    assert BatchMoveMixin._sanitize_split_folder_name('a' * 100).startswith('a')
    assert len(BatchMoveMixin._sanitize_split_folder_name('a' * 100)) <= 80


def test_split_destination_for_image_facets():
    base = str(Path('/tmp/out'))
    img = {
        'generator': 'webui',
        'checkpoint': 'D:/models/foo.safetensors',
        'checkpoint_normalized': 'foo',
        'user_rating': 5,
    }
    assert BatchMoveMixin._split_destination_for_image(base, img, None) == base
    gen_dest = BatchMoveMixin._split_destination_for_image(base, img, 'generator')
    assert Path(gen_dest).name == 'webui'
    ckpt_dest = BatchMoveMixin._split_destination_for_image(base, img, 'checkpoint')
    assert Path(ckpt_dest).name == 'foo'
    rating_dest = BatchMoveMixin._split_destination_for_image(base, img, 'rating')
    assert Path(rating_dest).name == 'star-5'
    missing = {}
    unknown_dest = BatchMoveMixin._split_destination_for_image(base, missing, 'generator')
    assert Path(unknown_dest).name == 'unknown'


def test_batch_move_request_accepts_split_by():
    req = BatchMoveRequest(
        generators=['webui'],
        destination_folder='/tmp/out',
        split_by='checkpoint',
    )
    assert req.split_by == 'checkpoint'
    req_none = BatchMoveRequest(
        generators=['webui'],
        destination_folder='/tmp/out',
        split_by='none',
    )
    assert req_none.split_by is None


def test_batch_move_request_rejects_bad_split_by():
    with pytest.raises(ValidationError):
        BatchMoveRequest(
            generators=['webui'],
            destination_folder='/tmp/out',
            split_by='tags',
        )


def _add_images(tmp_path, rows):
    import database as db

    for number, (generator, checkpoint, stars) in enumerate(rows):
        path = tmp_path / f'split-{number}.png'
        image_id = db.add_image(
            path=str(path), filename=path.name, generator=generator, prompt='splittoken', metadata_json='{}', checkpoint=checkpoint,
        )
        with db.get_db() as conn:
            conn.execute('UPDATE images SET user_rating = ? WHERE id = ?', (stars, image_id))
            conn.commit()


def test_folders_of_a_run_are_counted_before_it_starts(test_client, tmp_path):
    _add_images(tmp_path, [
        ('nai', None, 0),
        ('comfyui', 'one.safetensors', 5),
        ('comfyui', 'one.safetensors', 5),
        ('comfyui', 'two.safetensors', 0),
    ])
    body = {'prompts': ['splittoken'], 'prompt_match_mode': 'contains', 'destination_folder': ''}

    def folders(split_by):
        response = test_client.post('/api/batch-move/folders', json={**body, 'split_by': split_by})
        assert response.status_code == 200, response.text
        answer = response.json()
        assert answer['total'] == 4
        return [(one['folder'], one['count']) for one in answer['folders']]

    assert folders('generator') == [('comfyui', 3), ('nai', 1)]
    assert folders('checkpoint') == [('one', 2), ('two', 1), ('unknown', 1)]
    assert folders('rating') == [('star-5', 2), ('unrated', 2)]
    assert folders(None) == [('', 4)]


def test_folders_are_not_counted_for_the_whole_library_by_accident(test_client):
    response = test_client.post('/api/batch-move/folders', json={'destination_folder': 'x', 'split_by': 'generator'})
    assert response.status_code == 422 or response.status_code == 400
