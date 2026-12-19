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
def test_all_rules_disabled_returns_original_name_and_bytes(client, name, data):
    response = upload(client, name, data, strength="deep", naming=False, comments=False, formatting=False)
    assert response.status_code == 200, response.content
    assert response.content == data
    assert response.headers["content-type"] == "application/octet-stream"
    assert response.headers["content-disposition"] == f"attachment; filename*=UTF-8''{quote(name)}"
    assert response.headers["x-code-files"] == "1"
    assert response.headers["x-rewrite-mode"] == "rules"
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
    response = upload(client, "作业.zip", data, formatting=False)
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/zip"
    assert response.headers["x-code-files"] == "2"
    assert response.headers["x-rewrite-mode"] == "rules"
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


@pytest.mark.parametrize(
    ("name", "original", "expected"),
    [
        (
            "演示.cpp",
            b"// Step 1: Add values\r\nint add(int a,int b){int final_result=a+b;return final_result;}\r\n",
            b"int add(int a, int b) { int ans = a + b; return ans; }\r\n",
        ),
        (
            "a.PY",
            b"\xef\xbb\xbfdef f(x):\r\n    # Step 1: Add one\r\n    final_result=x+1\r\n    return final_result\r\n",
            b"\xef\xbb\xbfdef f(x):\r\n    ans = x + 1\r\n    return ans\r\n",
        ),
        (
            "top.v",
            b"module top(input a,b,output y);\n// Step 1: XOR\nassign y=a^b;\nendmodule\n",
            b"module top(input a, b, output y);\nassign y = a ^ b;\nendmodule\n",
        ),
        ("中文.py", "# 步骤 1：求和\nx=1+2\n".encode("gbk"), "x = 1 + 2\n".encode("gbk")),
    ],
)
def test_rewrites_are_stable_and_round_trip(client, name, original, expected):
    response = upload(client, name, original)
    assert response.status_code == 200
    assert response.content == expected
    assert response.headers["x-changed-files"] == "1"
    assert response.headers["x-output-size"] == str(len(expected))
    again = upload(client, name, expected)
    assert again.content == expected
    assert again.headers["x-changed-files"] == "0"


def test_verilog_tasks_and_ports(client):
    src = b"""module top(input final_result, output y);
function automatic integer inc(input integer x);
  integer temporary_value;
  begin temporary_value=x+1; inc=temporary_value; end
endfunction
assign y=final_result;
endmodule"""
    assert upload(client, "top.v", src, formatting=False).content == src.replace(b"temporary_value", b"tmp")


def test_comment_policies(client):
    src = b'#!/usr/bin/python\n# coding: utf-8\n# Step 1: read\ns="# keep"  # inline\nx=1  # noqa\n'
    assert upload(client, "a.py", src, comment_mode="keep", formatting=False).content == src
    result = upload(client, "a.py", src, comment_mode="remove", formatting=False).content
    assert result == src.replace(b"# Step 1: read", b"").replace(b"  # inline", b"")
    assert upload(client, "a.py", src, comment_mode="bad").status_code == 422


@pytest.mark.parametrize(
    ("name", "src", "expected"),
    [
        (
            "a.cpp",
            b'// SPDX-License-Identifier: MIT\nint/**/x = 2; // test\nconst char *s=R"(// hello)";',
            b'// SPDX-License-Identifier: MIT\nint x = 2;\nconst char *s=R"(// hello)";',
        ),
        (
            "top.v",
            b'\x60timescale 1ns / 1ps\nmodule top;\n// synthesis translate_off\n// test\ninitial $display("// data");\n// synthesis translate_on\nendmodule',
            b'\x60timescale 1ns / 1ps\nmodule top;\n// synthesis translate_off\n\ninitial $display("// data");\n// synthesis translate_on\nendmodule',
        ),
        (
            "a.py",
            b'"""# documentation"""\nx = """hello\n# comment\n"""\n# test\n',
            b'"""# documentation"""\nx = """hello\n# comment\n"""\n\n',
        ),
    ],
)
def test_remove_only_ordinary_comments(client, name, src, expected):
    assert upload(client, name, src, comment_mode="remove", formatting=False).content == expected


@pytest.mark.parametrize(
    ("name", "src"),
    [
        ("a.py", b"def f(final_result):\n    return final_result\n"),
        ("a.py", b"def f(ans):\n    final_result=ans+1\n    return final_result\n"),
        ("a.py", b"def f(x):\n    final_result=x+1\n    return f'{final_result=}'\n"),
        ("a.py", b"def f(x):\n    final_result=x+1\n    return locals()['final_result']\n"),
        ("a.py", b"def f(x):\n    final_result=x+1\n    return lambda: final_result\n"),
        ("a.py", b"def f(x):\n    final_result=x\n    return g(final_result=final_result)\n"),
        ("a.cpp", b"#define STR(x) #x\nint f(){int final_result=1; return STR(final_result)[0];}"),
        ("a.cpp", b"int f(){int final_result=1;{int final_result=2;}return final_result;}"),
        ("a.cpp", b"int final_result=42; int f(){return final_result;}"),
        ("top.v", b"module top(input a,output final_result);assign final_result=a;endmodule"),
    ],
)
def test_avoid_unsafe_renames(client, name, src):
    assert upload(client, name, src, formatting=False, strength="deep").content == src


@pytest.mark.parametrize("name", ["elapsed_time_ms", "available_quantity", "durationMs", "sensorVoltageMv"])
def test_deep_retains_meaning_and_units(client, name):
    data = f"def elapsed(start_ms,end_ms):\n    {name}=end_ms-start_ms\n    return {name}/1000\n".encode()
    assert upload(client, "x.py", data, strength="deep", formatting=False).content == data


def test_deep_removes_only_redundant_suffix_and_avoids_collisions(client):
    data = b"def f(x):\n    custom_score_value=x+1\n    return custom_score_value+2\n"
    short = upload(client, "x.py", data, strength="deep", formatting=False).content
    assert short == data.replace(b"custom_score_value", b"custom_score")
    assert upload(client, "x.py", short, strength="deep", formatting=False).content == short
    clash = data.replace(b"f(x)", b"f(x, custom_score)")
    assert upload(client, "x.py", clash, strength="deep", formatting=False).content == clash


def test_profiles_and_overrides(client):
    data = b"def add(a,b):\n    final_result=a+b\n    return final_result\n"
    light = upload(client, "x.py", data, strength="light").content
    assert b"final_result = a+b" in light
    standard = upload(client, "x.py", data).content
    assert b"ans = a + b" in standard
    assert b"final_result = a + b" in upload(client, "x.py", data, naming=False).content
    data = b"def f(x):\n    custom_score_value=x+1\n    return custom_score_value\n"
    assert b"custom_score_value" in upload(client, "f.py", data).content
    assert b"custom_score_value" not in upload(client, "f.py", data, strength="deep").content


def test_mixed_zip_preserves_unmodified_members_and_reports(client):
    script = zipfile.ZipInfo("src/代码.py")
    script.external_attr = 0o100755 << 16
    script.comment = b"hello"
    items = [
        (script, b"x=1"),
        ("a.cpp", b"int x=2;"),
        ("top.v", b"module top; wire a; assign a=1; endmodule"),
        ("broken.py", b"def f(:"),
        ("app.asm", b"nop"),
        ("empty/", b""),
        ("a.bin", b"\x01\x00"),
        ("inner.zip", b"hello"),
    ]
    response = upload(client, "混合.zip", bundle(items))
    assert response.status_code == 200
    assert response.headers["x-code-files"] == "5"
    assert response.headers["x-changed-files"] == "3"
    assert response.headers["x-skipped-files"] == "2"
    with zipfile.ZipFile(io.BytesIO(response.content)) as z:
        assert z.testzip() is None
        assert z.comment == b"project"
        assert z.namelist() == [script.filename] + [name for name, _ in items[1:]]
        assert z.getinfo(script.filename).comment == script.comment
        assert z.getinfo(script.filename).external_attr == script.external_attr
        assert z.read(script.filename) == b"x = 1"
        assert z.read("a.cpp") == b"int x = 2;"
        assert b"a = 1" in z.read("top.v")
        for name, value in items[3:]:
            assert z.read(name) == value


@pytest.mark.parametrize(
    ("name", "data", "reason"),
    [
        ("a.py", b"def bad(:\nx=1", "syntax"),
        ("a.cpp", b"int main( { int x=1;", "syntax"),
        ("top.v", b"module top; assign y=; endmodule", "syntax"),
        ("other.asm", b"nop", "unsupported"),
        pytest.param("huge.py", b"x=2\n" * 140000, "limit", id="huge"),
    ],
)
def test_skips_are_explicit(client, name, data, reason):
    result = upload(client, name, data)
    assert result.status_code == 200
    assert result.content == data
    assert result.headers["x-rewrite-reason"] == reason
    assert result.headers["x-skipped-files"] == "1"


@pytest.mark.parametrize(
    ("name", "original", "expected"),
    [
        (
            "main.cpp",
            b"int f() {\nint n = 2;\nif (n) {\nreturn 1;\n}\nreturn 0;\n}\n",
            b"int f() {\n    int n = 2;\n    if (n) {\n        return 1;\n    }\n    return 0;\n}\n",
        ),
        (
            "top.v",
            b"module m(input clk, output reg q);\nalways @(posedge clk) begin\nq<=~q;\nend\nendmodule\n",
            b"module m(input clk, output reg q);\n  always @(posedge clk) begin\n    q <= ~q;\n  end\nendmodule\n",
        ),
        (
            "f.py",
            b"def f(x):\n  if x:\n    return 'x=y'\n  return x+1\n",
            b"def f(x):\n  if x:\n    return 'x=y'\n  return x + 1\n",
        ),
    ],
)
def test_deep_block_indentation(client, name, original, expected):
    assert upload(client, name, original, strength="deep").content == expected


def test_utf16_and_bom(client):
    data = "def f(x):\r\n    return x+1\r\n".encode("utf-16")
    assert upload(client, "demo.py", data).content == data.decode("utf-16").replace("x+1", "x + 1").encode(
        "utf-16"
    )


def test_report_counts_and_encoding(client):
    src = b"def f(x):\n    # Step 1: add\n    final_result=x+1\n    return final_result\n"
    r = upload(client, "demo.py", src)
    assert r.headers["x-source-encoding"] == "utf-8"
    assert r.headers["x-renamed-symbols"] == "1"
    assert r.headers["x-edited-comments"] == "1"
    assert r.headers["x-spacing-edits"] == "4"


def test_light_preserves_all_names_and_function_calls(client):
    data = b"def f(a,b):\n    final_result=a+b\n    return final_result\n"
    assert upload(client, "demo.py", data, strength="light").content == data.replace(b"a,b", b"a, b").replace(
        b"result=", b"result = "
    )


def test_macro_and_literal_guards(client):
    data = b'#define STRINGIFY(x) #x\nconst char* s = STRINGIFY(x+1);\nconst char* t = R"(// Step 1: x)";\n'
    assert upload(client, "demo.cpp", data, strength="deep", comment_mode="remove").content == data


def test_local_in_file_with_imports_and_loop_iterator(client):
    module = b"import math\n\ndef root(x):\n    final_result=math.sqrt(x)\n    return final_result\n"
    assert upload(client, "main.py", module, formatting=False).content == module.replace(
        b"final_result", b"ans"
    )
    loop = b"int f(int n){int sum=0;for(int current_index=0;current_index<n;current_index++){sum+=current_index;}return sum;}"
    output = upload(client, "main.cpp", loop).content
    assert b"for (int i = 0; i < n; i++) { sum += i; } return sum;" in output
    ambiguous = (
        b"int f(int n){for(int current_index=0;current_index<n;current_index++){}return current_index;}"
    )
    assert upload(client, "main.cpp", ambiguous, formatting=False).content == ambiguous


def test_protect_license_paragraph(client):
    data = b"// Copyright (c) Example\n// Permission is hereby granted\n// as provided below\n\n// noisy\nint x = 1;\n"
    assert upload(client, "license.cpp", data, comment_mode="remove").content == data.replace(
        b"// noisy", b""
    )


def test_avoid_splitting_cpp_macro_argument_content(client):
    src = b"#define PRINT(t) #t\nconst char* txt=PRINT(x+1);\n"
    assert b"PRINT(x+1)" in upload(client, "a.cpp", src).content


def test_comment_templates_and_normal_explanation(client):
    data = "# 这个函数用于计算总和\n# 防止溢出，先转成整数\nx = 2\n".encode()
    assert upload(client, "demo.py", data).content == data.replace("这个函数用于".encode(), b"")


@pytest.mark.parametrize(
    ("name", "original", "expected", "lines"),
    [
        (
            "sum.cpp",
            "int add(int a,int b) {\n    // 步骤 1：计算两数之和\n    int ans = a+b;\n    // 返回结果\n    return ans;\n}\n",
            "int add(int a,int b) {\n    int ans = a+b;\n    return ans;\n}\n",
            "2,4",
        ),
        (
            "sum.py",
            "def add(a, b):\r\n    # 计算两个数的和。\r\n    return a+b\r\n",
            "def add(a, b):\r\n    return a+b\r\n",
            "2",
        ),
        (
            "sum.py",
            "# Calculate the sum of two numbers\ndef add(a,b):\n    return a + b\n",
            "def add(a,b):\n    return a + b\n",
            "1",
        ),
        (
            "sum.cpp",
            "int sum(int a,int b) { return a+b; /* add two numbers */ }",
            "int sum(int a,int b) { return a+b; }",
            "",
        ),
        (
            "sum.py",
            "result = x + y   # 两数相加\nprint(result)  # 输出结果\n",
            "result = x + y\nprint(result)\n",
            "",
        ),
        (
            "sum.v",
            "module add(input a,b,output y);\n// 计算 a 和 b 的和\nassign y=a+b;\nendmodule\n",
            "module add(input a,b,output y);\nassign y=a+b;\nendmodule\n",
            "2",
        ),
        ("count.py", "# 初始化计数器\ncount = 0\ncount += 1 # 计数器加一\n", "count = 0\ncount += 1\n", "1"),
        ("sum.cpp", "// 求和\nint n=a+b;\nint line=__LINE__;\n", "\nint n=a+b;\nint line=__LINE__;\n", ""),
    ],
)
def test_drop_only_redundant_comments(client, name, original, expected, lines):
    result = upload(client, name, original.encode(), formatting=False, naming=False)
    assert result.content == expected.encode()
    assert result.headers.get("x-removed-lines", "") == lines
    assert int(result.headers["x-edited-comments"]) >= 1
    assert (
        upload(client, name, original.encode(), formatting=False, naming=False, comment_mode="keep").content
        == original.encode()
    )
    assert upload(client, name, result.content, formatting=False, naming=False).content == result.content


@pytest.mark.parametrize(
    ("name", "source"),
    [
        ("sum.py", "# 计算两数之和\nx = a - b\n"),
        ("sum.py", "# 计算两数之和\nx = reduce(add, values, 0)\n"),
        ("sum.py", "# 计算两数之和，先转成整型避免溢出\nx = a + b\n"),
        ("sum.py", "# 计算 a 和 b 的和\nx = m + n\n"),
        ("sum.py", "s = '# 计算两数之和'\n# 计算两数之和\n\nx = a + b\n"),
        ("sum.py", "# 初始化计数器\nmax_retries = 0\n"),
        ("sum.py", "# 求和\ndef update(a,b):\n    x = a+b\n    log(x)\n    return x\n"),
        ("sum.cpp", "// SPDX-License-Identifier: MIT\n// 计算两数之和\nint x=a+b;\n"),
        ("sum.cpp", "/// 计算两数之和\nint add(int a,int b){return a+b;}\n"),
        ("sum.v", "module top(input a,b,output y);\n// 保留进位\nassign y=a+b;\nendmodule"),
        (
            "sum.v",
            "module top(input a,b,output y);\n// synthesis translate_off\nassign y=a+b;\n// synthesis translate_on\nendmodule",
        ),
    ],
)
def test_keep_explanations_or_mismatched_context(client, name, source):
    response = upload(client, name, source.encode(), formatting=False, naming=False)
    assert response.content == source.encode()
    assert response.headers["x-edited-comments"] == "0"


def test_zip_prunes_simple_comments_in_each_language(client):
    src = {
        "sum.py": "# 计算两数之和\nx=a+b\n",
        "sum.cpp": "int add(int a,int b){\n// 计算两数之和\nreturn a+b;\n}\n",
        "sum.v": "module top(input a,b,output y);\n// 计算两数之和\nassign y=a+b;\nendmodule\n",
    }
    archive = bundle(list(src.items()) + [("note.txt", "// 计算两数之和")])
    response = upload(client, "example.zip", archive, formatting=False)
    assert response.headers["x-edited-comments"] == "3"
    assert not response.headers.get("x-removed-lines")
    with zipfile.ZipFile(io.BytesIO(response.content)) as z:
        for name in src:
            assert "计算两数之和" not in z.read(name).decode()
        assert z.read("note.txt").decode() == "// 计算两数之和"
