import asyncio
import io
import json
import os
import zipfile
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from starlette.requests import Request
from starlette.datastructures import UploadFile

import simple_backend as backend


def test_file_size_limit_parses_common_units():
    assert backend._parse_size_limit("500MB") == 500_000_000
    assert backend._parse_size_limit("2 GiB") == 2 * 1024**3


def test_chunk_text_preserves_every_character_with_token_limits():
    source_text = "🙂 café conversation content\n" * 30000

    chunks = backend._chunk_text(source_text, "test-source")

    assert len(chunks) > 1
    assert "".join(chunks) == source_text
    assert all(
        len(backend.encoder.encode(chunk, disallowed_special=())) <= 80000
        for chunk in chunks
    )


def test_structured_export_processes_more_than_5000_messages():
    messages = [
        f"Conversation message {index} contains useful context."
        for index in range(5002)
    ]

    assert len(backend.extract_text_from_structure(messages)) == len(messages)


def test_text_deduplication_does_not_discard_different_long_paragraphs():
    common_prefix = "A persistent conversation detail. " * 12
    first = f"{common_prefix}The final detail is alpha."
    second = f"{common_prefix}The final detail is beta."

    extracted = backend.extract_from_text_content(f"{first}\n\n{second}")

    assert len(extracted) == 2
    assert "alpha" in extracted[0]
    assert "beta" in extracted[1]


def test_invalid_json_export_fails_instead_of_being_treated_as_plain_text():
    with pytest.raises(ValueError, match="Invalid JSON export"):
        backend.extract_from_text_content('{"messages": [}')


def test_zip_expanded_size_limit_is_enforced(monkeypatch):
    archive_bytes = io.BytesIO()
    with zipfile.ZipFile(archive_bytes, "w") as archive:
        archive.writestr("conversations.json", '{"message": "large enough"}')

    monkeypatch.setattr(backend, "MAX_ZIP_EXPANDED_BYTES", 10)

    with pytest.raises(ValueError, match="expands beyond"):
        backend.extract_text_from_zip(archive_bytes.getvalue())


def test_staged_upload_rejects_files_over_configured_limit(monkeypatch):
    upload = UploadFile(filename="export.txt", file=io.BytesIO(b"123456"))
    monkeypatch.setattr(backend, "MAX_UPLOAD_BYTES", 5)

    with pytest.raises(HTTPException) as error:
        asyncio.run(backend.stage_uploaded_file(upload, upload.filename))

    assert error.value.status_code == 413


def test_staged_upload_writes_to_disk_without_returning_file_content(monkeypatch):
    upload = UploadFile(filename="export.txt", file=io.BytesIO(b"conversation text"))
    monkeypatch.setattr(backend, "MAX_UPLOAD_BYTES", 100)

    staged_path, file_size = asyncio.run(
        backend.stage_uploaded_file(upload, upload.filename)
    )
    try:
        assert file_size == len(b"conversation text")
        with open(staged_path, "rb") as staged_file:
            assert staged_file.read() == b"conversation text"
    finally:
        backend.remove_staged_file(staged_path)
    assert not os.path.exists(staged_path)


def test_streamed_raw_upload_enforces_file_size_limit(monkeypatch):
    messages = iter([
        {"type": "http.request", "body": b"1234", "more_body": True},
        {"type": "http.request", "body": b"56", "more_body": False},
    ])

    async def receive():
        return next(messages)

    request = Request(
        {"type": "http", "method": "POST", "path": "/upload", "headers": []},
        receive,
    )
    monkeypatch.setattr(backend, "MAX_UPLOAD_BYTES", 5)

    with pytest.raises(HTTPException) as error:
        asyncio.run(backend.stage_request_body(request, "export.json"))

    assert error.value.status_code == 413


def test_failed_analysis_chunk_is_not_reported_as_completed(monkeypatch):
    class FakeSupabase:
        def __init__(self):
            self.status_updates = []

        def rpc(self, _name, params):
            self.status_updates.append(params)
            return SimpleNamespace(execute=lambda: SimpleNamespace(data=None))

    fake_supabase = FakeSupabase()
    uploads = {}

    async def download(key, silent_404=False):
        if key.endswith("/chunked.json"):
            return json.dumps(["first chunk", "second chunk"])
        return None

    async def analyze_chunk(*, chunk_idx, **_kwargs):
        if chunk_idx == 1:
            raise RuntimeError("upstream unavailable")
        return {
            "index": chunk_idx,
            "analysis": "Successful analysis",
            "input_tokens": 10,
            "output_tokens": 5,
            "cost": 0.1,
        }

    async def upload(key, content):
        uploads[key] = content
        return True

    monkeypatch.setattr(backend, "supabase", fake_supabase)
    monkeypatch.setattr(backend, "download_from_r2_async", download)
    monkeypatch.setattr(backend, "get_openai_client", lambda: object())
    monkeypatch.setattr(backend, "_analyze_single_chunk", analyze_chunk)
    monkeypatch.setattr(backend, "upload_to_r2_async", upload)
    monkeypatch.setattr(backend, "delete_from_r2", lambda _key: True)
    monkeypatch.setattr(backend, "log_source_processing", lambda *args, **kwargs: None)
    monkeypatch.setattr(backend, "log_chunk_analysis", lambda *args, **kwargs: None)
    monkeypatch.setattr(backend, "MEMORY_TREE_ENABLED", False)

    user = backend.AuthenticatedUser("user-id", "user@example.com", "user/user-id")
    asyncio.run(backend.analyze_source_chunks("pack-id", "source-id", "export.txt", user))

    final_update = fake_supabase.status_updates[-1]
    assert final_update["status_param"] == "failed"
    assert final_update["processed_chunks_param"] == 1
    source_analysis = next(
        content for key, content in uploads.items() if key.endswith("/analyzed.txt")
    )
    assert source_analysis == "Successful analysis"
    assert "could not be analyzed" not in source_analysis


def test_empty_tree_response_includes_pack_name(monkeypatch):
    class EmptyNodesQuery:
        def select(self, *_args):
            return self

        def eq(self, *_args):
            return self

        def order(self, *_args, **_kwargs):
            return self

        def execute(self):
            return SimpleNamespace(data=[])

    class FakeSupabase:
        def table(self, _name):
            return EmptyNodesQuery()

        def rpc(self, _name, _params):
            return SimpleNamespace(
                execute=lambda: SimpleNamespace(data=[{"pack_name": "Study Pack"}])
            )

    monkeypatch.setattr(backend, "supabase", FakeSupabase())
    response = asyncio.run(
        backend.get_pack_tree_nodes(
            "pack-id",
            SimpleNamespace(user_id="user-id")
        )
    )

    assert response == {
        "pack_id": "pack-id",
        "pack_name": "Study Pack",
        "scopes": {},
        "total_nodes": 0,
        "tree_available": False,
    }
