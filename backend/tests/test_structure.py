from __future__ import annotations

import io
import json
import zipfile

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


@pytest.fixture(scope="module")
def api(tmp_path_factory):
    with TestClient(
        create_app(Settings(data_dir=tmp_path_factory.mktemp("structure"), database_url="sqlite://"))
    ) as client:
        yield client


def send(api, name, source, rules="all", **kwargs):
    options = dict(naming=False, formatting=False, comment_mode="keep", refactors=rules)
    options.update(kwargs)
    response = api.post(
        "/api/rewrite",
        files={"file": (name, source.encode() if isinstance(source, str) else source)},
        data=options,
    )
    assert response.status_code == 200, response.content
    return response


@pytest.mark.parametrize("source", ["values", "self.values", "get_values()", "global_list", "out", "item"])
def test_collect_parameter_only(api, source):
    src = f"def squares(values):\n    out = []\n    for item in {source}:\n        out.append(item * item)\n    return out\n"
    result = send(api, "s.py", src, rules="collect", strength="deep").text
    expected = (
        "def squares(values):\n    return [item * item for item in values]\n" if source == "values" else src
    )
    assert result == expected
    assert send(api, "s.py", result, rules="collect", strength="deep").text == result


@pytest.mark.parametrize(
    ("ext", "source", "expected", "rule"),
    [
        ("py", "def add(a, b):\n    total = a + b\n    return total\n", "return a + b", "inline"),
        ("cpp", "int add(int a, int b) { int total = a + b; return total; }", "{ return a + b; }", "inline"),
        ("c", "int diff(int a, int b){int diff = a - b; return diff;}", "return a - b;", "inline"),
        ("java", "class A {static int f(int n){int ans = n * 2; return ans;}}", "return n * 2;", "inline"),
        ("cs", "class A {int F(int x){int y = x + 1; return y;}}", "return x + 1;", "inline"),
        ("go", "package m\nfunc add(a,b int) int { x := a + b; return x }\n", "return a + b", "inline"),
        ("rs", "fn add(a:i32,b:i32)->i32 { let x = a + b; return x; }", "return a + b;", "inline"),
        ("kt", "fun f(a: Int): Int {\n    val temp = a + 2\n    return temp\n}\n", "return a + 2", "inline"),
        (
            "swift",
            "func f(_ a: Int) -> Int {\n    let temp = a + 2\n    return temp\n}\n",
            "return a + 2",
            "inline",
        ),
        ("js", "function add(a,b){const value = a + b; return value;}", "return a + b;", "inline"),
        (
            "ts",
            "function add(a:number,b:number) {let value = a + b; return value;}",
            "return a + b;",
            "inline",
        ),
        ("tsx", "function f(x:number){const v = x + 2; return v;}", "return x + 2;", "inline"),
        (
            "py",
            "def f(x):\n    if x is None:\n        return True\n    return False\n",
            "return x is None",
            "boolean",
        ),
        (
            "py",
            "def f(x):\n    if x:\n        return False\n    else:\n        return True\n",
            "return not (x)",
            "boolean",
        ),
        (
            "py",
            "def f(x):\n    if x > 0:\n        return True\n    else:\n        return False\n",
            "return bool(x > 0)",
            "boolean",
        ),
        ("js", "function f(x) { if (x) return true; else return false; }", "return !!(x);", "boolean"),
        (
            "java",
            "class A { boolean ok(int x){if (x >= 0) { return true; } return false;} }",
            "return x >= 0;",
            "boolean",
        ),
        (
            "cpp",
            "bool ok(int x) { if (x < 1) return false; else return true; }",
            "return !(x < 1);",
            "boolean",
        ),
        ("c", "int ok(int x) { if (x < 1) return 1; return 0; }", "return x < 1;", "boolean"),
        (
            "go",
            "package m\nfunc ok(x int) bool { if x > 0 { return true }; return false }\n",
            "return x > 0",
            "boolean",
        ),
        (
            "py",
            "def best(a,b):\n    if a > b:\n        return a\n    else:\n        return b\n",
            "return a if a > b else b",
            "choice",
        ),
        ("js", "function best(a,b){if (a>b) {return a;} return b;}", "return a>b ? a : b;", "choice"),
        (
            "cpp",
            "int best(int a,int b){if(a > b){return a;}else{return b;}}",
            "return a > b ? a : b;",
            "choice",
        ),
        (
            "py",
            "def f(x,y):\n    if x:\n        if y > 2:\n            return y\n    return 0\n",
            "if (x) and (y > 2):\n        return y",
            "guards",
        ),
        (
            "py",
            "def squares(n):\n    items = []\n    for i in range(n):\n        items.append(i * i)\n    return items\n",
            "return [i * i for i in range(n)]",
            "collect",
        ),
        (
            "cpp",
            "int f(int x,int y) { if (x>0) { if (y>2) return x; } return 0; }",
            "if ((x>0) && (y>2)) return x;",
            "guards",
        ),
        ("js", "function f(x,y){if(x){if(y){return 1;}}return 0;}", "if ((x) && (y)) return 1;", "guards"),
        ("py", "def f(n):\n    for i in range(0, n, 1):\n        print(i)\n", "for i in range(n):", "range"),
        (
            "py",
            "def f(n):\n    for i in range(2, n, 1):\n        print(i)\n",
            "for i in range(2, n):",
            "range",
        ),
        ("cpp", "void f(int n) {for(int i=0;i<n;i=i+1){} }", "i += 1", "update"),
        ("java", "class A{void f(int n){for(int i=0;i<n;i=i+1){}}}", "i += 1", "update"),
        ("js", "function f(n){for(let i=0;i<n;i=i+2){}}", "i += 2", "update"),
        (
            "v",
            "module m(input [7:0] a, output [7:0] y);\nassign y = {a[7:4],a[3:0]};\nendmodule\n",
            "assign y = a[7:0];",
            "slice",
        ),
        (
            "sv",
            "module m(input [7:0] d, output [2:0] y); assign y = {d[5],d[4],d[3]}; endmodule",
            "assign y = d[5:3];",
            "slice",
        ),
        (
            "v",
            "module m(input a, output [3:0] y); assign y = {a,a,a,a}; endmodule",
            "assign y = {4{a}};",
            "repeat",
        ),
    ],
)
def test_edits(api, ext, source, expected, rule):
    name = "example." + ext
    response = send(api, name, source, rule, strength="deep")
    assert expected in response.content.decode(), (response.content, response.headers.get("x-rewrite-reason"))
    assert json.loads(response.headers["x-refactor-counts"]) == {rule: 1}
    assert send(api, name, response.content, rule, strength="deep").content == response.content
    assert send(api, name, source, "off", strength="deep").content == source.encode()
    assert send(api, name, source, rule, strength="light").content == source.encode()


@pytest.mark.parametrize(
    ("ext", "src"),
    [
        ("py", "def f(a):\n    t = other(a)\n    return t\n"),
        ("py", "def f(a):\n    t = a + 1  # unit conversion\n    return t\n"),
        ("py", "def f(a):\n    t = a + 1\n    # important\n    return t\n"),
        ("py", "def f(a):\n    t = a + 1\n    return t  # reason\n"),
        ("py", "def f(a):\n    t = a + 1\n    return t\n    yield t\n"),
        ("py", "def f(a):\n    try:\n        t = a + 1\n        return t\n    finally:\n        print(t)\n"),
        ("py", "def range(n,m):\n    return [0]\nfor i in range(0,4):\n    print(i)\n"),
        (
            "py",
            "def f(n):\n    out=[]\n    for i in range(n):\n        out.append(len(out))\n    return out\n",
        ),
        ("py", "def f(n):\n    out=[]\n    for i in range(n):\n        out.append(i)\n    return i, out\n"),
        (
            "py",
            "def f(n):\n    out=[]\n    for i in range(n):\n        out.append(i)\n        print(i)\n    return out\n",
        ),
        (
            "py",
            "def f(n):\n    out=[]\n    for i in range(n):\n        out.append(i) # important\n    return out\n",
        ),
        ("cpp", "int f(Flag x,Flag y) { if(x){if(y)return 1;}return 0;}"),
        ("cpp", "int f(int x,int y) { if(x){if(y)return 1;else return 2;}else return 0;}"),
        ("go", "package m\ntype Flag bool\nfunc f(x Flag) bool { if x {return true};return false }\n"),
        ("v", "module m(input [7:0] a,output [7:0] y);assign y={a[7:4],a[3:0]};assign z = ;endmodule"),
        ("py", "def f(range,n):\n    for i in range(0,n,1):\n        print(i)\n"),
        ("py", "range = custom\ndef f(n):\n    for i in range(0,n):\n        pass\n"),
        ("py", "def f(n):\n    for i in range(0,n,-1):\n        print(i)\n"),
        ("py", "def f(bool,x):\n    if x:\n        return True\n    return False\n"),
        ("py", "def f(x):\n    if x:\n        if ok():\n            return x\n    return 0\n"),
        ("py", "def f(x):\n    if test(x):\n        return 1\n    return 0\n"),
        (
            "py",
            "def f(x):\n    if x:\n        return True\n    elif other:\n        return False\n    return False\n",
        ),
        ("cpp", "long f(int a,int b){short t=a+b;return t;}"),
        ("cpp", "int f(double a){int tmp=a+1;return tmp;}"),
        ("cpp", "bool f(Thing x){if(x>2) return true; return false;}"),
        ("cpp", "#define add(a,b) ((a)+(b))\nint f(int a,int b){int t=a+b;return t;}"),
        ("cpp", "int f(int a,int b){int t=a+b;return t;}\nint line=__LINE__;\n"),
        ("cpp", "void f(){for(Counter i=0;i<n;i=i+1){}}"),
        ("cpp", "int f(int x,int y){if(x>y) return x; else return 0.5;}"),
        ("js", "const src = 'if(x) return true; return false;';"),
        ("js", "function f(x){const value=call(x);return value;}"),
        ("js", "function f(x){const value=x+1;return {value};}"),
        ("js", "function f(x){const value=x+1;return eval('value');}"),
        ("js", "function f(x){if(x) return true; else if (y) return false;return true;}"),
        ("go", "package m\nfunc f(x int) int{if x>0 {return 1};return 2}\n"),
        ("v", "module m(input [7:0] a, output [7:0] y); assign y = {a[7:5],a[3:0]}; endmodule"),
        ("v", "module m(input [0:7] a, output [7:0] y); assign y = {a[0:3],a[4:7]}; endmodule"),
        ("v", "module m(input [7:0] a,b,output [7:0] y); assign y = {a[7:4],b[3:0]}; endmodule"),
        ("v", "module m(input a,output [3:0] y); assign y = {func(),func(),func(),func()}; endmodule"),
        ("v", "module m(input a,output reg y); always @* if(a) y=1'b1; else y=1'b0; endmodule"),
        ("sh", "if [ -f foo ]; then echo true; else echo false; fi\n"),
    ],
)
def test_skips(api, ext, src):
    response = send(api, "skip." + ext, src, strength="deep")
    assert response.content == src.encode()
    assert json.loads(response.headers["x-refactor-counts"]) == {}


def test_line_mapping_and_encoding(api):
    src = "def f(a,b):\r\n    # 计算两数之和\r\n    result=a+b\r\n    return result\r\n\r\ndef g(x):\r\n    if x is None:\r\n        return True\r\n    return False\r\n"
    for codec in ("utf-8-sig", "utf-16", "gbk"):
        r = send(api, "sum.py", src.encode(codec), comment_mode="shorten", formatting=True)
        assert (
            r.content
            == "def f(a, b):\r\n    return a + b\r\n\r\ndef g(x):\r\n    return x is None\r\n".encode(codec)
        )
        assert r.headers["x-removed-lines"] == "2,4,8,9"
        assert json.loads(r.headers["x-refactor-lines"]) == [[3, "inline"], [7, "boolean"]]


def test_archive_and_option_validation(api):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("a/x.py", "def f(n):\n    x = n + 1\n    return x\n")
        z.writestr("y.js", "function f(a){if(a) return true;return false;}")
        z.writestr("z.cpp", "int add(int a,int b) { int x=a+b;return x; }")
        z.writestr("a/asset.dat", b"\x00abc")
    result = send(api, "zip.zip", buf.getvalue(), "inline,boolean")
    assert json.loads(result.headers["x-refactor-counts"]) == {"inline": 2, "boolean": 1}
    assert result.headers["x-changed-files"] == "3"
    assert json.loads(result.headers["x-refactor-lines"]) == []
    with zipfile.ZipFile(io.BytesIO(result.content)) as z:
        assert z.read("a/asset.dat") == b"\x00abc"
        assert b"return n + 1" in z.read("a/x.py")
    assert (
        api.post(
            "/api/rewrite", files={"file": ("x.py", b"x = 1")}, data={"refactors": "unknown"}
        ).status_code
        == 422
    )


def test_modes_and_legacy_default(api):
    source = "def f(x):\n    if x:\n        return 3\n    return 0\n"
    assert send(api, "f.py", source, "all").content == source.encode()
    assert send(api, "f.py", source, "inline", strength="deep").content == source.encode()
    assert send(api, "f.py", source, "choice", strength="deep").content != source.encode()
    legacy = b"def f(a):\n    ans = a + 1\n    return ans\n"
    assert api.post("/api/rewrite", files={"file": ("x.py", legacy)}).content == legacy


def test_catalog_refactors(api):
    languages = api.get("/api/rewrite/formats").json()["languages"]
    supported = [item for item in languages if item["refactors"]]
    assert len(supported) == 13
    for item in supported:
        name = "demo" + item["extensions"][0]
        result = send(
            api, name, item["example"], strength="deep", comment_mode="shorten", formatting=True, naming=True
        )
        counts = json.loads(result.headers["x-refactor-counts"])
        assert counts and set(counts) <= set(item["refactors"]), item["name"]
        assert (
            send(
                api,
                name,
                result.content,
                strength="deep",
                comment_mode="shorten",
                formatting=True,
                naming=True,
            ).content
            == result.content
        ), item["name"]


def test_structure_limits_and_annotated_return(api):
    code = "".join(
        f"def ok{i}(n) -> bool:\n    if n>1:\n        return True\n    return False\n" for i in range(120)
    )
    r = send(api, "limit.py", code)
    assert json.loads(r.headers["x-refactor-counts"]) == {"boolean": 96}
    assert r.content.count(b"return bool(n>1)") == 96
    assert r.content.count(b"return False") == 24
    assert len(json.loads(r.headers["x-refactor-lines"])) == 96


def test_no_partial_rewrite_on_invalid_verilog(api):
    src = "module m(input [7:0] d,output [7:0] y);assign y={d[7:4],d[3:0]};assign z=;endmodule"
    result = send(api, "invalid.sv", src)
    assert result.headers["x-rewrite-reason"] == "syntax" and result.content == src.encode()


def test_nested_rules_and_line_numbers(api):
    code = "def squares(n):\n    out=[]\n    for i in range(0,n,1):\n        out.append(i*i)\n    return out\n\ndef bounded(x,y):\n    if x:\n        if y:\n            return x\n    return 0\n"
    result = send(api, "combined.py", code, strength="deep")
    assert result.headers["x-removed-lines"] == "3,4,5,9"
    assert json.loads(result.headers["x-refactor-lines"]) == [[2, "collect"], [8, "guards"]]
    assert b"return [i*i for i in range(n)]" in result.content
    assert b"range(0,n,1)" in send(api, "keep.py", code, "collect", strength="deep").content
