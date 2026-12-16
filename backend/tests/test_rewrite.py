from __future__ import annotations

import io
import stat
import zipfile
from urllib.parse import quote

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


@pytest.fixture
def client(tmp_path):
    settings = Settings(data_dir=tmp_path, database_url="sqlite://", max_zip_files=10)
    with TestClient(create_app(settings)) as api:
        yield api
    assert not list(tmp_path.rglob("*.*"))


def upload(client, filename, data, **options):
    return client.post("/api/rewrite", files={"file": (filename, data)}, data=options)


def bundle(items):
    archive = io.BytesIO()
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as z:
        z.comment = b"project"
        for name, data in items:
            z.writestr(name, data)
    return archive.getvalue()


@pytest.mark.parametrize(
    ("name", "data"),
    [
        ("求和 示例.cpp", "// 计算总和\r\nint main(){return 0;}\r\n".encode("gbk")),
        ("sum.v", b"module sum(input a,b,output y); assign y=a+b; endmodule"),
        ("a.PY", b"\xef\xbb\xbfprint('hi')\r\n"),
        ("main.c", b"int main(){return 0;}"),
        ("Main.java", b"class Main { int n=1; }"),
        ("ui.tsx", b"const foo=()=> <div>a+b</div>"),
        ("main.js", b"const x=1+2"),
        ("main.go", b"package main\nfunc main(){x:=1+2}\n"),
        ("main.rs", b"fn main(){let x=1+2;}"),
        ("Main.cs", b"class Main { int x=2; }"),
    ],
)
def test_preview_returns_original_name_and_exact_bytes(client, name, data):
    response = upload(client, name, data, strength="deep", naming=True, comments=False, structure=True)
    assert response.status_code == 200, response.content
    assert response.content == data
    assert response.headers["content-type"] == "application/octet-stream"
    assert response.headers["content-disposition"] == f"attachment; filename*=UTF-8''{quote(name)}"
    assert response.headers["x-code-files"] == "1"
    assert response.headers["x-rewrite-mode"] == "preview"
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-content-type-options"] == "nosniff"


def test_archive_retains_paths_metadata_assets_and_bytes(client):
    script = zipfile.ZipInfo("src/代码.py")
    script.external_attr = 0o100755 << 16
    script.comment = b"entry"
    items = [
        (script, b"x=2"),
        ("lib/a.v", b"module a; endmodule"),
        ("README.md", b"hello"),
        ("assets/a.png", b"\x00\xff"),
        ("empty/", b""),
        ("other.zip", b"not scanned"),
    ]
    data = bundle(items)
    response = upload(client, "作业.zip", data)
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/zip"
    assert response.headers["x-code-files"] == "2"
    assert response.headers["x-rewrite-mode"] == "preview"
    assert response.content == data


@pytest.mark.parametrize(
    ("name", "data", "status"),
    [
        ("a.exe", b"test", 422),
        ("a.py", b"", 422),
        ("bad.v", b"\x00\x00", 422),
        ("bad.zip", b"not zip", 400),
        ("test.zip", bundle([("a.md", b"123")]), 422),
        ("test.zip", bundle([("../foo.py", b"x=1")]), 400),
        ("test.zip", bundle([("a.py", b"x=1"), ("A.py", b"x=2")]), 400),
        ("test.zip", bundle([("src/a.py", b"x=1"), ("src", b"hello")]), 400),
        ("big.zip", bundle([(f"x{i}.py", b"x=1") for i in range(11)]), 413),
    ],
)
def test_reject_invalid_input(client, name, data, status):
    response = upload(client, name, data)
    assert response.status_code == status
    assert response.json()["error"]["message"]


def test_block_link_and_limit_expansion(client, tmp_path):
    link = zipfile.ZipInfo("link.py")
    link.create_system = 3
    link.external_attr = stat.S_IFLNK << 16
    assert upload(client, "a.zip", bundle([(link, b"path")])).status_code == 400
    with TestClient(
        create_app(
            Settings(
                data_dir=tmp_path, database_url="sqlite://", max_upload_bytes=200, max_extracted_bytes=500
            )
        )
    ) as limited:
        assert upload(limited, "a.py", b"x" * 201).status_code == 413
        assert upload(limited, "a.zip", bundle([("a.py", b"x" * 501)])).status_code == 413


def test_bad_option_rejected(client):
    assert upload(client, "a.py", b"x=2", strength="invalid").status_code == 422
    assert upload(client, "a.py", b"x=2", naming="invalid").status_code == 422


def test_formats_match_settings(client):
    formats = client.get("/api/rewrite/formats").json()
    assert {".cpp", ".v", ".py", ".zip"}.issubset(formats["extensions"])
    assert formats["max_bytes"] == 20 * 1024 * 1024


def test_reject_overly_deep_or_damaged_members(client):
    data = bundle([("a/" * 200 + "main.py", b"x=1")])
    assert upload(client, "project.zip", data).status_code == 400
    damaged = bytearray(bundle([("a.py", b"print(1)")]))
    damaged[36] ^= 1
    assert upload(client, "project.zip", bytes(damaged)).status_code == 400
