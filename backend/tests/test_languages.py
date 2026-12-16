"""End-to-end contracts for the language catalog and mixed projects."""

from __future__ import annotations

import io
import zipfile
from urllib.parse import quote

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.services.source_style import Options, style_source


@pytest.fixture(scope="module")
def api(tmp_path_factory):
    with TestClient(
        create_app(Settings(data_dir=tmp_path_factory.mktemp("data"), database_url="sqlite://"))
    ) as client:
        yield client


def send(api, name, data, **options):
    result = api.post("/api/rewrite", files={"file": (name, data)}, data=options)
    assert result.status_code == 200, (name, result.content[:200])
    assert result.headers["content-disposition"] == f"attachment; filename*=UTF-8''{quote(name)}"
    assert result.headers["x-skipped-files"] == "0", (name, result.headers["x-rewrite-reason"])
    return result


def test_all_catalog_examples_and_extensions(api):
    catalog = api.get("/api/rewrite/formats").json()
    extensions = []
    for info in catalog["languages"]:
        source = info["example"].encode()
        suffix = info["extensions"][0]
        result = send(api, "示例" + suffix.upper(), source)
        assert result.content != source, info["name"]
        if info["name"] != "TSX":
            assert int(result.headers["x-edited-comments"]) > 0, info["name"]
            stripped = style_source(
                source, suffix, Options(comment_mode="remove", formatting=False, naming=False)
            )
            assert stripped.comments and not stripped.reason, suffix
        if info["formatting"]:
            assert int(result.headers["x-spacing-edits"]) > 0, info["name"]
        if info["naming"] and info["name"] not in ("Verilog", "TSX"):
            assert result.headers["x-renamed-symbols"] == "1", info["name"]
        windows = style_source(source.replace(b"\n", b"\r\n"), suffix, Options())
        assert windows.data == result.content.replace(b"\n", b"\r\n"), suffix
        for ext in info["extensions"]:
            extensions.append(ext)
            assert style_source(source, ext, Options()).data == result.content, ext
        assert style_source(result.content, suffix, Options()).data == result.content, suffix
        assert (
            style_source(source, suffix, Options(naming=False, formatting=False, comment_mode="keep")).data
            == source
        )
    assert sorted(extensions) == catalog["rewritable"]
    assert len(extensions) == len(set(extensions))
    assert set(extensions) <= set(catalog["extensions"])


@pytest.mark.parametrize(
    ("suffix", "code", "expected"),
    [
        (
            ".js",
            "function f(a,b){\n// 计算两数之和\nconst finalResult=a+b;\nreturn finalResult;\n}",
            "const ans = a + b;",
        ),
        (".ts", "function add(a:number,b:number){\n// 计算两数之和\nreturn a+b;\n}", "return a + b;"),
        (".c", "int add(int a,int b){\n// 计算两数之和\nreturn a+b;\n}", "return a + b;"),
        (
            ".java",
            "class X{int f(int a,int b){\n// 计算两数之和\nint finalResult=a+b;\nreturn finalResult;\n}}",
            "int ans = a + b;",
        ),
        (
            ".rs",
            "fn f(a:i32,b:i32)->i32{\n// 计算两数之和\nlet final_result=a+b;\nreturn final_result;\n}",
            "let ans = a + b;",
        ),
        (
            ".go",
            "package m\nfunc f(a,b int) int {\n// 计算两数之和\nfinalResult:=a+b\nreturn finalResult\n}\n",
            "ans := a + b",
        ),
        (".cs", "class X{int F(int a,int b){\n// 计算两数之和\nreturn a+b;\n}}", "return a + b;"),
        (".lua", "-- 计算两数之和\nlocal result=a+b\n", "local result = a + b"),
        (".php", "<?php\n// 计算两数之和\n$result=$a+$b;\n", "$result = $a + $b;"),
        (".m", "% 计算两数之和\nresult=a+b;\n", "result = a + b;"),
        (
            ".vhdl",
            "entity t is end t;\narchitecture rtl of t is begin\n-- 步骤 1：组合逻辑\ny<=a xor b;\nend rtl;\n",
            "y <= a xor b;",
        ),
        (".sql", "SELECT a+b FROM items;", "SELECT a + b FROM items"),
    ],
)
def test_core_language_rules(api, suffix, code, expected):
    result = send(api, "test" + suffix, code.encode())
    text = result.content.decode()
    assert expected in text
    assert "计算两数之和" not in text and "步骤 1" not in text


@pytest.mark.parametrize(
    ("suffix", "code", "preserved"),
    [
        (
            ".js",
            "const re=/a=b/; const x=\x60a+b // keep \x24{a+b}\x60;\n//# sourceMappingURL=a.js.map\n",
            ["a=b", "\x60a+b // keep \x24{a+b}\x60", "//# sourceMappingURL=a.js.map"],
        ),
        (".ts", "// @ts-expect-error\nconst x=3+4;", ["// @ts-expect-error"]),
        (".jsx", 'const view=<b title="ok">a+b,c=0</b>;', ['<b title="ok">a+b,c=0</b>']),
        (".tsx", "const view=<span title='a=b'>{'a+b'}</span>;", ["<span title='a=b'>{'a+b'}</span>"]),
        (
            ".go",
            "//go:build linux\n// +build linux\n\npackage m\n//go:noinline\nfunc f() int {return 3+4}\n",
            ["//go:build linux", "// +build linux", "//go:noinline"],
        ),
        (
            ".rs",
            '/// Adds two values\nfn f() { let x=3+4; println!("a+b,c={}",x); }',
            ["/// Adds two values", 'println!("a+b,c={}",x)'],
        ),
        (
            ".sh",
            "#!/bin/bash\n# shellcheck disable=SC2086\nname='a+b'\n# remove me\necho $name\n",
            ["#!/bin/bash", "# shellcheck disable=SC2086", "name='a+b'"],
        ),
        (".rb", "# frozen_string_literal: true\nx='a+b'\n", ["# frozen_string_literal: true", "'a+b'"]),
        (".ps1", "#requires -Version 5.1\n$x='a+b'\n", ["#requires -Version 5.1", "$x='a+b'"]),
        (
            ".html",
            "<!-- remove me -->\n<script>const x='// abc';</script><p>a+b,c=0</p>",
            ["<script>const x='// abc';</script><p>a+b,c=0</p>"],
        ),
        (".sql", "SELECT /*+ INDEX(t idx) */ a+b FROM t;", ["/*+ INDEX(t idx) */"]),
        (".css", "/* remove me */\n.x::before { content:'a+b,c=d'; }", ["'a+b,c=d'"]),
        (".lua", "local msg='-- a+b'\n-- remove me\nprint(msg)", ["'-- a+b'"]),
        (
            ".vhd",
            "entity t is end t;\n-- synthesis translate_off\n-- synthesis translate_on\n",
            ["-- synthesis translate_off", "-- synthesis translate_on"],
        ),
    ],
)
def test_protected_literals_and_directives(api, suffix, code, preserved):
    result = send(api, "test" + suffix, code.encode(), strength="deep", comment_mode="remove")
    for value in preserved:
        assert value in result.content.decode()
    assert b"remove me" not in result.content


@pytest.mark.parametrize(
    ("suffix", "code"),
    [
        (".js", "function f(){ const finalResult=3; return { finalResult }; }"),
        (".js", "function f(){ const finalResult=3; return eval('finalResult'); }"),
        (".ts", "const finalResult=3; export { finalResult };"),
        (".java", "class X{int finalResult=3; int f(){return finalResult;}}"),
        (".cs", "class X{string F(){int finalResult=3;return nameof(finalResult);}}"),
        (".go", "package x\nfunc f(ans int) int { finalResult:=ans+1; return finalResult }\n"),
        (".rs", 'fn f(){let final_result=3; println!("{final_result}");}'),
    ],
)
def test_no_unsafe_binding_changes(api, suffix, code):
    result = send(api, "test" + suffix, code.encode(), formatting=False)
    assert result.content == code.encode()


def test_mixed_project(api):
    buf = io.BytesIO()
    untouched = {
        "README.md": b"read me",
        "data.bin": b"\x00\xff",
        "sample.asm": b"nop",
        "broken.js": b"function ({",
    }
    with zipfile.ZipFile(buf, "w") as archive:
        for info in api.get("/api/rewrite/formats").json()["languages"]:
            archive.writestr("项目/test" + info["extensions"][0], info["example"])
        for name, payload in untouched.items():
            archive.writestr(name, payload)
    result = api.post("/api/rewrite", files={"file": ("all.zip", buf.getvalue())})
    assert result.status_code == 200
    with zipfile.ZipFile(buf) as original, zipfile.ZipFile(io.BytesIO(result.content)) as revised:
        assert original.namelist() == revised.namelist()
        assert int(result.headers["x-changed-files"]) == len(original.namelist()) - len(untouched)
        assert result.headers["x-skipped-files"] == "2"
        for name in original.namelist():
            assert (revised.read(name) == original.read(name)) == (name in untouched), name


@pytest.mark.parametrize(
    ("name", "source", "expected"),
    [
        ("Makefile", "# Step 1: build\nall:\n\techo hello\n", "# build\nall:\n\techo hello\n"),
        ("CMakeLists.txt", "# Step 1: setup\nproject(test)\n", "# setup\nproject(test)\n"),
        ("Dockerfile", "FROM scratch\n# Step 1: setup\nCOPY a /a\n", "FROM scratch\n# setup\nCOPY a /a\n"),
        ("example.vim", '" Step 1: init\r\nlet a = 5\r\n', '" init\r\nlet a = 5\r\n'),
    ],
)
def test_special_names_and_windows_lines(api, name, source, expected):
    assert send(api, name, source.encode()).content == expected.encode()


@pytest.mark.parametrize(
    ("ext", "source", "expected"),
    [
        (".html", "<span>a</span><!-- test --><span>b</span>", "<span>a</span><span>b</span>"),
        (".css", "a{--test:blue;color:red;}", "a{--test:blue;color: red;}"),
        (".tex", "cat %comment\ndog\n", "cat %\ndog\n"),
    ],
)
def test_whitespace_affects_rendering(api, ext, source, expected):
    assert send(api, "test" + ext, source.encode(), comment_mode="remove").content == expected.encode()


@pytest.mark.parametrize("section", ['/* int x; */\nimport "C"', 'import (\n/* int x; */\n"C"\n)'])
def test_cgo_preserves_c_declarations(section):
    source = ("package test\n" + section + "\n").encode()
    result = style_source(source, ".go", Options(comment_mode="remove"))
    assert result.data == source and result.reason == "directive"


@pytest.mark.parametrize(
    ("ext", "source", "expected"),
    [
        (".zig", "fn add(a: i32,b: i32) i32 { return a+b; }\n", "return a + b;"),
        (".r", "add <- function(a,b) { a+b }\n", "function(a, b)"),
        (
            ".tsx",
            "function f(a:number,b:number){const finalResult=a+b;return finalResult;}\nconst view=<b>{f(3,4)}</b>;",
            "return ans;",
        ),
    ],
)
def test_spacing_and_tsx_binding(api, ext, source, expected):
    assert expected in send(api, "test" + ext, source.encode()).content.decode()


def test_named_files_inside_zip(api):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as archive:
        archive.writestr("build/CMakeLists.txt", "# Step 1: setup\nproject(test)\n")
        archive.writestr("project/Makefile", "# Step 1: build\nall:\n\techo hello\n")
        archive.writestr("project/README.txt", "# Step 1: read\n")
    result = send(api, "project.zip", buf.getvalue())
    assert result.headers["x-changed-files"] == "2"
    with zipfile.ZipFile(io.BytesIO(result.content)) as out:
        assert out.read("build/CMakeLists.txt") == b"# setup\nproject(test)\n"
        assert out.read("project/Makefile") == b"# build\nall:\n\techo hello\n"
        assert out.read("project/README.txt") == b"# Step 1: read\n"
