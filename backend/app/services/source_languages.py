"""One source of truth for the upload API, syntax rules and interactive examples."""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from typing import Literal, cast

import tree_sitter_cpp
import tree_sitter_python
import tree_sitter_verilog
from tree_sitter import Language
from tree_sitter_language_pack import SupportedLanguage, get_language

from app.services.refactor import available


@dataclass(frozen=True)
class SourceLanguage:
    key: str
    name: str
    suffixes: str
    example: str
    support: Literal["comments", "formatting", "naming"] = "comments"

    @property
    def extensions(self) -> list[str]:
        return ["." + suffix for suffix in self.suffixes.split()]

    def public(self) -> dict[str, object]:
        return {
            "name": self.name,
            "extensions": self.extensions,
            "example": self.example,
            "refactors": available(self.key),
            "naming": self.support == "naming",
            "formatting": self.support != "comments",
        }


# The first suffix is used for the downloadable example. Additional suffixes
# share the grammar and its rules. Tests exercise every example and alias.
LANGUAGES = (
    SourceLanguage(
        "cpp",
        "C++",
        "cpp cc cxx hpp hxx h hh ipp tpp inl ixx cppm cxxm ccm",
        "#include <iostream>\n\nint add(int a,int b) {\n    // 步骤 1：计算两数之和\n    int final_result=a+b;\n    return final_result;\n}\n\nint larger(int a,int b) {\n    if (a>b) return a;\n    return b;\n}\n\nint main() {\n    for (int i=0; i<3; i=i+1) {\n        std::cout<<larger(add(i, 4), 5)<<std::endl;\n    }\n    return 0;\n}\n",
        "naming",
    ),
    SourceLanguage(
        "py",
        "Python",
        "py pyw pyi",
        "def add(a,b):\n    # 步骤 1：计算两数之和\n    final_result=a+b\n    return final_result\n\n\ndef positive(n):\n    if n>0:\n        return True\n    return False\n\n\ndef best(a,b):\n    if a>b:\n        return a\n    return b\n\n\ndef squares(n):\n    xs=[]\n    for i in range(n):\n        xs.append(i*i)\n    return xs\n\n\nfor i in range(0,3,1):\n    if positive(i):\n        print(best(add(i,4),5))\n",
        "naming",
    ),
    SourceLanguage(
        "v",
        "Verilog",
        "v vh sv svh verilog",
        "module mask(input enable,input [7:0] data,output [7:0] y);\n  // 步骤 1：禁用时将输出清零\n  wire [7:0] mask_bits;\n  assign mask_bits={enable,enable,enable,enable,enable,enable,enable,enable};\n  assign y=data & mask_bits;\nendmodule\n",
        "naming",
    ),
    SourceLanguage(
        "c",
        "C",
        "c",
        "int add(int a,int b) {\n    // 计算两数之和\n    int final_result=a+b;\n    return final_result;\n}\n",
        "naming",
    ),
    SourceLanguage(
        "java",
        "Java",
        "java",
        "class Example {\n    static int add(int a,int b) {\n        // 计算两数之和\n        int finalResult=a+b;\n        return finalResult;\n    }\n}\n",
        "naming",
    ),
    SourceLanguage(
        "javascript",
        "JavaScript",
        "js jsx mjs cjs",
        "function add(a,b) {\n  // 计算两数之和\n  const finalResult=a+b;\n  return finalResult;\n}\n",
        "naming",
    ),
    SourceLanguage(
        "typescript",
        "TypeScript",
        "ts mts cts",
        "function add(a: number,b: number): number {\n  // 计算两数之和\n  const finalResult=a+b;\n  return finalResult;\n}\n",
        "naming",
    ),
    SourceLanguage(
        "tsx",
        "TSX",
        "tsx",
        "function add(a: number,b: number) {\n  const sum=a+b;\n  return sum;\n}\n\nfunction View() {\n  const value=add(3,4);\n  return <span>{value}</span>;\n}\n",
        "naming",
    ),
    SourceLanguage(
        "go",
        "Go",
        "go",
        "package main\n\nfunc add(a,b int) int {\n    // 计算两数之和\n    finalResult:=a+b\n    return finalResult\n}\n",
        "naming",
    ),
    SourceLanguage(
        "rust",
        "Rust",
        "rs",
        "fn add(a: i32,b: i32) -> i32 {\n    // 计算两数之和\n    let final_result=a+b;\n    return final_result;\n}\n",
        "naming",
    ),
    SourceLanguage(
        "csharp",
        "C#",
        "cs csx",
        "class Example {\n    static int Add(int a,int b) {\n        // 计算两数之和\n        int finalResult=a+b;\n        return finalResult;\n    }\n}\n",
        "naming",
    ),
    SourceLanguage(
        "kotlin",
        "Kotlin",
        "kt kts",
        "fun add(a: Int,b: Int): Int {\n    // 计算两数之和\n    val finalResult=a+b\n    return finalResult\n}\n",
        "naming",
    ),
    SourceLanguage(
        "swift",
        "Swift",
        "swift",
        "func add(_ a: Int,_ b: Int) -> Int {\n    // 计算两数之和\n    let finalResult=a+b\n    return finalResult\n}\n",
        "naming",
    ),
    SourceLanguage(
        "dart",
        "Dart",
        "dart",
        "int add(int a,int b) {\n  // 计算两数之和\n  final result=a+b;\n  return result;\n}\n",
        "formatting",
    ),
    SourceLanguage(
        "php",
        "PHP",
        "php phtml php5 php7 php8",
        "<?php\nfunction add($a,$b) {\n    // 计算两数之和\n    $result=$a+$b;\n    return $result;\n}\n",
        "formatting",
    ),
    SourceLanguage(
        "ruby",
        "Ruby",
        "rb rbw rake gemspec ru",
        "def add(a,b)\n  # 计算两数之和\n  result=a+b\n  result\nend\n",
        "formatting",
    ),
    SourceLanguage(
        "lua",
        "Lua",
        "lua",
        "local function add(a,b)\n  -- 计算两数之和\n  local result=a+b\n  return result\nend\n",
        "formatting",
    ),
    SourceLanguage(
        "scala",
        "Scala",
        "scala sc sbt",
        "object Example {\n  def add(a: Int,b: Int): Int = {\n    // 计算两数之和\n    val result=a+b\n    result\n  }\n}\n",
        "formatting",
    ),
    SourceLanguage(
        "groovy",
        "Groovy",
        "groovy gvy gy gsh gradle",
        "def add(a,b) {\n    // 步骤 1：合并两项\n    def result=a+b\n    return result\n}\n",
    ),
    SourceLanguage(
        "r",
        "R",
        "r rscript",
        "add <- function(a,b) {\n  # 步骤 1：合并两项\n  result<-a+b\n  result\n}\n",
        "formatting",
    ),
    SourceLanguage(
        "matlab",
        "MATLAB",
        "m",
        "function result = add(a,b)\n    % 计算两数之和\n    result=a+b;\nend\n",
        "formatting",
    ),
    SourceLanguage(
        "julia",
        "Julia",
        "jl",
        "function add(a,b)\n    # 计算两数之和\n    result=a+b\n    return result\nend\n",
        "formatting",
    ),
    SourceLanguage(
        "vhdl",
        "VHDL",
        "vhd vhdl",
        "library ieee;\nuse ieee.std_logic_1164.all;\nentity gate is\n  port(a,b: in std_logic; y: out std_logic);\nend gate;\narchitecture rtl of gate is\nbegin\n  -- 步骤 1：组合逻辑\n  y<=a xor b;\nend rtl;\n",
        "formatting",
    ),
    SourceLanguage(
        "arduino",
        "Arduino",
        "ino",
        "void setup() {\n  // 步骤 1：设置初值\n  int value=3+4;\n}\nvoid loop() {}\n",
        "formatting",
    ),
    SourceLanguage(
        "cuda",
        "CUDA",
        "cu cuh",
        "__global__ void add(int *out,int a,int b) {\n    // 步骤 1：写入输出\n    out[0]=a+b;\n}\n",
        "formatting",
    ),
    SourceLanguage(
        "glsl",
        "GLSL",
        "glsl vert frag geom tesc tese comp vs",
        "float add(float a,float b) {\n    // 计算两数之和\n    return a+b;\n}\n",
        "formatting",
    ),
    SourceLanguage(
        "hlsl",
        "HLSL",
        "hlsl hlsli fx fxh",
        "float add(float a,float b) {\n    // 计算两数之和\n    return a+b;\n}\n",
        "formatting",
    ),
    SourceLanguage(
        "wgsl",
        "WGSL",
        "wgsl",
        "fn add(a: i32,b: i32) -> i32 {\n    // 计算两数之和\n    return a+b;\n}\n",
        "formatting",
    ),
    SourceLanguage(
        "zig",
        "Zig",
        "zig",
        "fn add(a: i32,b: i32) i32 {\n    // 计算两数之和\n    return a+b;\n}\n",
        "formatting",
    ),
    SourceLanguage(
        "d", "D", "d di", "int add(int a,int b) {\n    // 计算两数之和\n    return a+b;\n}\n", "formatting"
    ),
    SourceLanguage(
        "solidity",
        "Solidity",
        "sol",
        "contract Example {\n    function add(uint a,uint b) public pure returns(uint) {\n        // 计算两数之和\n        return a+b;\n    }\n}\n",
        "formatting",
    ),
    SourceLanguage(
        "gdscript", "GDScript", "gd", "func add(a,b):\n    # 计算两数之和\n    return a+b\n", "formatting"
    ),
    SourceLanguage(
        "luau",
        "Luau",
        "luau",
        "local function add(a,b)\n    -- 计算两数之和\n    return a+b\nend\n",
        "formatting",
    ),
    SourceLanguage(
        "sql", "SQL", "sql ddl dml", "-- 步骤 1：合并两列\nSELECT a+b AS total FROM items;\n", "formatting"
    ),
    SourceLanguage(
        "bash", "Bash", "sh bash", '#!/usr/bin/env bash\n# 步骤 1：读取参数\nname="$1"\necho "$name"\n'
    ),
    SourceLanguage(
        "powershell",
        "PowerShell",
        "ps1 psm1 psd1",
        "# 步骤 1：读取参数\n$name=$args[0]\nWrite-Output $name\n",
    ),
    SourceLanguage("fish", "Fish", "fish", "# 步骤 1：读取参数\nset name $argv[1]\necho $name\n"),
    SourceLanguage("perl", "Perl", "pl pm", "# 步骤 1：读取参数\nmy $name = shift;\nprint $name;\n"),
    SourceLanguage("haskell", "Haskell", "hs", "-- 步骤 1：合并两项\nadd a b=a+b\n"),
    SourceLanguage("ocaml", "OCaml", "ml", "(* 步骤 1：合并两项 *)\nlet add a b=a+b\n"),
    SourceLanguage(
        "elixir",
        "Elixir",
        "ex exs",
        "defmodule Example do\n  # 步骤 1：合并两项\n  def add(a,b), do: a+b\nend\n",
        "formatting",
    ),
    SourceLanguage(
        "erlang",
        "Erlang",
        "erl hrl",
        "-module(example).\n-export([add/2]).\n% 步骤 1：合并两项\nadd(A,B) -> A+B.\n",
        "formatting",
    ),
    SourceLanguage("fsharp", "F#", "fs fsx", "// 步骤 1：合并两项\nlet add a b=a+b\n"),
    SourceLanguage(
        "fortran",
        "Fortran",
        "f90 f95 f03 f08 f18",
        "program example\n  integer :: result\n  ! 步骤 1：合并两项\n  result=3+4\nend program example\n",
        "formatting",
    ),
    SourceLanguage(
        "pascal",
        "Pascal",
        "pas pp dpr",
        "program Example;\nbegin\n  // 步骤 1：输出结果\n  writeln(3+4);\nend.\n",
    ),
    SourceLanguage(
        "ada",
        "Ada",
        "adb ads",
        "procedure Example is\n  X : Integer;\nbegin\n  -- 步骤 1：合并两项\n  X:=3+4;\nend Example;\n",
        "formatting",
    ),
    SourceLanguage("nim", "Nim", "nim nims", "# 步骤 1：合并两项\nlet value=3+4\n"),
    SourceLanguage(
        "elm", "Elm", "elm", "module Example exposing (add)\n\n-- 步骤 1：合并两项\nadd a b = a + b\n"
    ),
    SourceLanguage("clojure", "Clojure", "clj cljs cljc", "; 步骤 1：合并两项\n(defn add [a b] (+ a b))\n"),
    SourceLanguage("scheme", "Scheme", "scm ss", "; 步骤 1：合并两项\n(define (add a b) (+ a b))\n"),
    SourceLanguage(
        "commonlisp", "Common Lisp", "lisp lsp", "; 步骤 1：合并两项\n(defun add (a b) (+ a b))\n"
    ),
    SourceLanguage(
        "racket", "Racket", "rkt", "#lang racket\n; 步骤 1：合并两项\n(define (add a b) (+ a b))\n"
    ),
    SourceLanguage("elisp", "Emacs Lisp", "el", "; 步骤 1：合并两项\n(defun add (a b) (+ a b))\n"),
    SourceLanguage("html", "HTML", "html htm", "<!-- 步骤 1：显示标题 -->\n<h1>Example</h1>\n"),
    SourceLanguage("vue", "Vue", "vue", "<!-- 步骤 1：显示标题 -->\n<template><h1>Example</h1></template>\n"),
    SourceLanguage("svelte", "Svelte", "svelte", "<!-- 步骤 1：显示标题 -->\n<h1>Example</h1>\n"),
    SourceLanguage("astro", "Astro", "astro", "<!-- 步骤 1：显示标题 -->\n<h1>Example</h1>\n"),
    SourceLanguage("css", "CSS", "css", "/* 步骤 1：设置标题颜色 */\nh1 { color:blue; }\n", "formatting"),
    SourceLanguage("scss", "SCSS", "scss", "// 步骤 1：设置标题颜色\nh1 { color:blue; }\n", "formatting"),
    SourceLanguage(
        "graphql", "GraphQL", "graphql gql graphqls", "# 步骤 1：读取名称\nquery Example { user { name } }\n"
    ),
    SourceLanguage(
        "proto",
        "Protocol Buffers",
        "proto",
        'syntax = "proto3";\nmessage Example {\n  // 步骤 1：记录编号\n  int32 id=1;\n}\n',
        "formatting",
    ),
    SourceLanguage("thrift", "Thrift", "thrift", "// 步骤 1：记录编号\nstruct Example { 1: i32 id }\n"),
    SourceLanguage("cmake", "CMake", "cmake", "# 步骤 1：编译程序\nadd_executable(app main.cpp)\n"),
    SourceLanguage("make", "Make", "mk mak", "# 步骤 1：编译程序\nall:\n\techo hello\n"),
    SourceLanguage(
        "terraform",
        "Terraform",
        "tf",
        '# 步骤 1：选择区域\nvariable "region" {\n  default="us-east-1"\n}\n',
        "formatting",
    ),
    SourceLanguage("hcl", "HCL", "hcl", '# 步骤 1：选择区域\nregion="us-east-1"\n', "formatting"),
    SourceLanguage("nix", "Nix", "nix", "# 步骤 1：合并两项\nlet x=3+4; in x\n", "formatting"),
    SourceLanguage("starlark", "Starlark", "bzl bazel", "# 步骤 1：合并两项\nresult=3+4\n", "formatting"),
    SourceLanguage("tcl", "Tcl", "tcl tk", "# 步骤 1：记录参数\nset name hello\n"),
    SourceLanguage("vim", "Vim Script", "vim", "\" 步骤 1：记录参数\nlet name = 'hello'\n"),
    SourceLanguage(
        "haxe",
        "Haxe",
        "hx",
        "// 步骤 1：合并两项\nclass Example {\n    static function main() {\n        trace(3 + 4);\n    }\n}\n",
    ),
    SourceLanguage(
        "apex",
        "Apex",
        "cls trigger",
        "public class Example {\n    // 步骤 1：合并两项\n    public static Integer add(Integer a,Integer b) { return a+b; }\n}\n",
        "formatting",
    ),
    SourceLanguage(
        "purescript", "PureScript", "purs", "module Example where\n-- 步骤 1：合并两项\nadd a b = a + b\n"
    ),
    SourceLanguage(
        "gleam",
        "Gleam",
        "gleam",
        "// 步骤 1：合并两项\npub fn add(a: Int,b: Int) -> Int { a+b }\n",
        "formatting",
    ),
    SourceLanguage(
        "odin",
        "Odin",
        "odin",
        "// 步骤 1：合并两项\nadd :: proc(a,b: int) -> int { return a+b }\n",
        "formatting",
    ),
    SourceLanguage(
        "ispc",
        "ISPC",
        "ispc isph",
        "// 步骤 1：合并两项\nint add(int a,int b) { return a+b; }\n",
        "formatting",
    ),
    SourceLanguage(
        "qmljs", "QML", "qml", "import QtQuick 2.0\n// 步骤 1：设置宽度\nItem { width: 40+2 }\n", "formatting"
    ),
    SourceLanguage(
        "wat",
        "WebAssembly Text",
        "wat",
        ";; 步骤 1：合并两项\n(module (func (result i32) i32.const 3 i32.const 4 i32.add))\n",
    ),
    SourceLanguage("llvm", "LLVM IR", "ll", "; 步骤 1：返回常量\ndefine i32 @value() {\n  ret i32 7\n}\n"),
    SourceLanguage(
        "actionscript", "ActionScript", "as", "// 步骤 1：合并两项\nvar value:int=3+4;\n", "formatting"
    ),
    SourceLanguage(
        "bicep", "Bicep", "bicep", "// 步骤 1：选择区域\nparam region string='eastus'\n", "formatting"
    ),
    SourceLanguage(
        "cairo",
        "Cairo",
        "cairo",
        "// 步骤 1：合并两项\nfn add(a: felt252,b: felt252) -> felt252 { a + b }\n",
        "formatting",
    ),
    SourceLanguage(
        "capnp",
        "Cap’n Proto",
        "capnp",
        "@0xabcdef1234567890;\n# 步骤 1：记录名称\nstruct Person {\n  name @0 :Text;\n}\n",
    ),
    SourceLanguage("fennel", "Fennel", "fnl", "; 步骤 1：合并两项\n(fn add [a b] (+ a b))\n"),
    SourceLanguage("gn", "GN", "gn gni", "# 步骤 1：设置选项\nis_debug=true\n", "formatting"),
    SourceLanguage(
        "hack",
        "Hack",
        "hack hhi",
        "<?hh\n// 步骤 1：合并两项\nfunction add(int $a,int $b): int { return $a + $b; }\n",
        "formatting",
    ),
    SourceLanguage(
        "hare",
        "Hare",
        "ha",
        "// 步骤 1：合并两项\nfn add(a: int,b: int) int = {\n    return a + b;\n};\n",
        "formatting",
    ),
    SourceLanguage("jsonnet", "Jsonnet", "jsonnet libsonnet", "// 步骤 1：设定名称\n{ name: 'example' }\n"),
    SourceLanguage("latex", "LaTeX", "tex sty", "% 步骤 1：显示标题\n\\section{Example}\n"),
    SourceLanguage("linkerscript", "Linker Script", "ld lds", "/* 步骤 1：设置入口 */\nENTRY(main)\n"),
    SourceLanguage(
        "ocaml_interface", "OCaml Interface", "mli", "(* 步骤 1：合并两项 *)\nval add : int -> int -> int\n"
    ),
    SourceLanguage("prisma", "Prisma", "prisma", "// 步骤 1：定义用户\nmodel User {\n  id Int @id\n}\n"),
    SourceLanguage("rego", "Rego", "rego", "package example\n# 步骤 1：设置初值\ndefault allow := false\n"),
    SourceLanguage(
        "smithy", "Smithy", "smithy", '$version: "2"\nnamespace example\n// 步骤 1：定义名称\nstring Name\n'
    ),
    SourceLanguage("sparql", "SPARQL", "rq sparql", "# 步骤 1：读取记录\nSELECT * WHERE { ?s ?p ?o }\n"),
    SourceLanguage("squirrel", "Squirrel", "nut", "// 步骤 1：合并两项\nlocal result=3+4;\n", "formatting"),
    SourceLanguage("tablegen", "TableGen", "td", "// 步骤 1：设置初值\ndefvar X=3;\n", "formatting"),
    SourceLanguage("typst", "Typst", "typ", "// 步骤 1：显示标题\n= Example\n"),
    SourceLanguage(
        "xml", "XML", "xml xsl xsd xslt xaml", "<!-- 步骤 1：显示标题 -->\n<title>Example</title>\n"
    ),
    SourceLanguage("agda", "Agda", "agda", "-- 步骤 1：声明模块\nmodule Example where\n"),
    SourceLanguage(
        "dockerfile",
        "Dockerfile",
        "dockerfile",
        "FROM scratch\n# 步骤 1：复制文件\nCOPY index.html /index.html\n",
    ),
    SourceLanguage("meson", "Meson", "meson", "# 步骤 1：编译程序\nproject('example', 'c')\n"),
    SourceLanguage("bitbake", "BitBake", "bb bbappend bbclass", '# 步骤 1：设置名称\nSUMMARY = "Example"\n'),
    SourceLanguage("ninja", "Ninja", "ninja", "# 步骤 1：配置编译器\ncc = gcc\n"),
    SourceLanguage(
        "firrtl",
        "FIRRTL",
        "fir",
        "circuit Example :\n  ; 步骤 1：设置初值\n  module Example :\n    output out : UInt<1>\n    out <= UInt(0)\n",
    ),
)

BY_KEY = {item.key: item for item in LANGUAGES}
EXTENSIONS = {ext: item.key for item in LANGUAGES for ext in item.extensions}
# Assembly dialects disagree on whether a semicolon begins a comment.
SUPPORTED_FORMATS = sorted([*EXTENSIONS, ".asm", ".s", ".zip"])
SPECIAL_NAMES = {
    "makefile": ".mk",
    "gnumakefile": ".mk",
    "cmakelists.txt": ".cmake",
    "dockerfile": ".dockerfile",
    "containerfile": ".dockerfile",
    "meson.build": ".meson",
    "rakefile": ".rake",
    "gemfile": ".rb",
}


@lru_cache(maxsize=len(LANGUAGES))
def grammar(key: str) -> Language:
    # Keep the original three grammars pinned. Load other bundled grammars
    # only when used, never resolving a package or user-provided name online.
    if key == "cpp":
        return Language(tree_sitter_cpp.language())
    if key == "py":
        return Language(tree_sitter_python.language())
    if key == "v":
        return Language(tree_sitter_verilog.language())
    return get_language(cast(SupportedLanguage, BY_KEY[key].key))
