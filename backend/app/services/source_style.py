"""Bounded syntax-aware edits for individual source files, without executing code."""

from __future__ import annotations

import ast
import codecs
import re
from dataclasses import dataclass
from typing import Literal

import tree_sitter_cpp
import tree_sitter_python
import tree_sitter_verilog
from tree_sitter import Language, Node, Parser

from app.services.comment_context import repeats_statement
from app.services.naming import local_edits

LANGUAGES = {
    "cpp": Language(tree_sitter_cpp.language()),
    "py": Language(tree_sitter_python.language()),
    "v": Language(tree_sitter_verilog.language()),
}
EXTENSIONS = {
    **dict.fromkeys((".cpp", ".cc", ".cxx", ".hpp", ".hxx", ".h"), "cpp"),
    **dict.fromkeys((".py", ".pyw"), "py"),
    **dict.fromkeys((".v", ".vh", ".sv", ".svh"), "v"),
}
MAX_SOURCE_BYTES = 512 * 1024


@dataclass(frozen=True)
class Options:
    strength: Literal["light", "standard", "deep"] = "standard"
    naming: bool = True
    comment_mode: Literal["keep", "shorten", "remove"] = "shorten"
    formatting: bool = True


@dataclass(frozen=True)
class Styled:
    data: bytes
    reason: str = ""
    encoding: str = ""
    renamed: int = 0
    comments: int = 0
    spacing: int = 0
    removed_lines: tuple[int, ...] = ()


class UnsafeEdit(Exception):
    """This file must go through unchanged."""


def _encoding(data: bytes, lang: str) -> tuple[bytes, str]:
    for bom, encoding in (
        (codecs.BOM_UTF8, "utf-8"),
        (codecs.BOM_UTF16_LE, "utf-16-le"),
        (codecs.BOM_UTF16_BE, "utf-16-be"),
    ):
        if data.startswith(bom):
            return bom, encoding
    if lang == "py":
        for line in data.split(b"\n", 2)[:2]:
            declared = re.match(rb"^[ \t]*#.*?coding[:=]\s*([-\w.]+)", line)
            if declared:
                name = declared[1].lower().replace(b"_", b"-")
                if name in {b"gbk", b"gb18030", b"gb2312", b"cp936"}:
                    return b"", "gb18030"
                if name not in {b"utf-8", b"utf8", b"ascii"}:
                    raise UnsafeEdit("encoding")
                return b"", "utf-8"
    try:
        data.decode("utf-8")
        return b"", "utf-8"
    except UnicodeDecodeError:
        return b"", "gb18030"


# Treat literals, directives and macro argument lists as opaque. This also keeps
# Python f-string debug output, C++ raw strings and Verilog attributes intact.
_OPAQUE = {
    "string",
    "concatenated_string",
    "string_literal",
    "raw_string_literal",
    "char_literal",
    "attribute_instance",
    "text_macro_usage",
    "escaped_identifier",
}


def _inspect(parser: Parser, data: bytes, lang: str) -> tuple[list[Node], list[tuple[int, str]]]:
    if lang == "v" and b'"' in data:
        # The Verilog grammar can interpret // within a literal as a comment.
        # Mask slashes only for parsing. All offsets and emitted bytes stay original.
        data = re.sub(
            rb'//[^\n]*|/\*.*?\*/|\\\S+|"(?:\\.|[^"\\\r\n])*"',
            lambda m: m[0].replace(b"/", b"_") if m[0].startswith(b'"') else m[0],
            data,
            flags=re.S,
        )
    tree = parser.parse(data)
    root = tree.root_node
    if root.has_error:
        raise UnsafeEdit("syntax")
    if root.descendant_count > 60_000:
        raise UnsafeEdit("limit")
    tokens = []
    shape = []
    stack = [(root, 0)]
    while stack:
        node, depth = stack.pop()
        if depth > 140:
            raise UnsafeEdit("limit")
        kind = node.type
        if kind != "comment":
            shape.append((depth, kind))
        opaque = (
            kind in _OPAQUE
            or kind.startswith("preproc_")
            or kind.endswith("compiler_directive")
            or (lang == "cpp" and kind == "argument_list")
        )
        if not node.child_count or opaque:
            if node.end_byte > node.start_byte:
                tokens.append(node)
        else:
            stack.extend((child, depth + 1) for child in reversed(node.children))
    if lang == "py":
        ast.parse(data.decode("utf-8"))
    return tokens, shape


_KEEP = re.compile(
    r"copyright|licen[sc]e|SPDX|@preserve|coding\s*[:=]|type\s*:|noqa|nosec|pylint|pyright|mypy|"
    r"pragma|fmt\s*:|isort|ruff\s*:|clang-|NOLINT|IWYU|NOSONAR|verilator|synopsys|synthesis|"
    r"translate_(?:off|on)|full_case|parallel_case|cadence|altera|xilinx|suppress|coverage:|"
    r"doctest:|版权所有|许可证|授权协议",
    re.I,
)
_STEP = re.compile(
    r"^(?:(?:step\s*|步骤\s*)\d+\s*[:：.、)\-]\s*|第[一二三四五六七八九十\d]+步\s*[:：、]?\s*|"
    r"(?:here we|we will|we first|now we|next we)\s+|(?:这个函数用于|该函数用于|此函数用于|本函数用于|这里我们|接下来我们|首先我们|然后我们|接下来)[，,：: ]*)+",
    re.I,
)


def _comment(raw: bytes, mode: str, data: bytes, tokens: list[Node], index: int) -> bytes:
    if mode == "keep" or raw.startswith((b"#!", b"//!", b"/*!")) or raw.rstrip().endswith(b"\\"):
        return raw
    text = raw.decode("utf-8")
    if _KEEP.search(text):
        return raw
    if mode == "remove":
        # A C-style comment can be the only separator between identifiers.
        return b"".join(re.findall(rb"\r\n|\n", raw))
    if "\n" in text or raw.startswith((b"///", b"/**", b"##")):
        return raw
    marker = "#" if text.startswith("#") else text[:2]
    end = " */" if marker == "/*" else ""
    body = text[len(marker) : -2 if end else None].strip()
    brief = _STEP.sub("", body).strip()
    if repeats_statement(brief, data, tokens, index):
        return b""
    if not brief or brief == body:
        return raw
    return (marker + " " + brief + end).encode()


_BINARY = {
    "binary_operator",
    "binary_expression",
    "comparison_operator",
    "expression",
    "constant_expression",
    "boolean_operator",
    "shift_expression",
    "relational_expression",
}
_ASSIGN = {"=", ":=", "+=", "-=", "*=", "/=", "%=", "|=", "&=", "^=", "<<=", ">>="}
_OPERATORS = {
    "+",
    "-",
    "*",
    "/",
    "%",
    "==",
    "!=",
    "<",
    ">",
    "<=",
    ">=",
    "&&",
    "||",
    "&",
    "|",
    "^",
    "<<",
    ">>",
    "//",
    "===",
    "!==",
}


def _spaced(node: Node, light: bool) -> bool:
    parent = node.parent
    if not parent:
        return False
    if node.type in _ASSIGN:
        return parent.type not in {"keyword_argument", "default_parameter", "operator_name"}
    return (
        not light
        and node.type in _OPERATORS
        and (parent.type in _BINARY or parent.type == "nonblocking_assignment")
    )


def _needs_gap(left: Node, right: Node, light: bool) -> bool:
    a, b = left.type, right.type
    if b in {";", ",", ")", "]"} or a in {"(", "["}:
        return False
    if a in {",", ";"} or _spaced(left, light) or _spaced(right, light):
        return True
    if light:
        return False
    if a in {"if", "for", "while", "switch", "catch"} and b == "(":
        return True
    if b == "{" and right.parent and right.parent.type == "compound_statement":
        return True
    if a == "{" and left.parent and left.parent.type == "compound_statement":
        return b != "}"
    if b == "}" and right.parent and right.parent.type == "compound_statement":
        return a != "{"
    return a == "}" and b in {"else", "return", "if", "for", "while", "switch", "break", "continue", "catch"}


def _indent(gap: bytes, node: Node, lang: str) -> bytes:
    """Only align the first token of a block child or its closing delimiter."""
    if lang == "py" or b"\n" not in gap or node.type.startswith("preproc_"):
        return gap
    prefix, _, leading = gap.rpartition(b"\n")
    if leading.strip(b" \t"):
        return gap
    blocks = {
        "compound_statement",
        "module_declaration",
        "seq_block",
        "function_body_declaration",
        "task_body_declaration",
    }
    depth = 0
    current = node
    while current.parent:
        parent = current.parent
        if parent.type in blocks:
            if depth == 0 and current.start_byte != node.start_byte:
                return gap
            depth += 1
        current = parent
    if not depth:
        return gap
    if node.type in {"}", "end", "endmodule", "endfunction", "endtask"}:
        depth -= 1
    return prefix + b"\n" + b" " * (depth * (4 if lang == "cpp" else 2))


def _license_blocks(data: bytes, tokens: list[Node]) -> set[int]:
    """Keep adjacent notice lines together even if only one mentions a license."""
    protected: set[int] = set()
    group: list[int] = []
    end = -1
    keep = False
    for token in tokens:
        if token.type != "comment":
            continue
        gap = data[end : token.start_byte]
        if gap.strip() or gap.count(b"\n") > 1:
            group.clear()
            keep = False
        end = token.end_byte
        group.append(token.start_byte)
        text = data[token.start_byte : end].decode()
        if keep:
            protected.add(token.start_byte)
        elif re.search(r"copyright|licen[sc]e|spdx|版权所有|许可证|授权协议", text, re.I):
            keep = True
            protected.update(group)
    return protected


def _edit(
    data: bytes, tokens: list[Node], lang: str, options: Options
) -> tuple[bytes, dict[int, bytes], int, int, tuple[int, ...]]:
    names = {}
    if options.naming and options.strength != "light":
        names = local_edits(tokens, data, lang, options.strength == "deep")
    protected = _license_blocks(data, tokens) if options.comment_mode != "keep" else set()
    out = bytearray()
    last = 0
    previous: Node | None = None
    comments = spacing = 0
    removed: list[int] = []
    # Removing entire lines changes source locations. Leave placeholders for line-sensitive code.
    compact = options.comment_mode == "shorten" and not re.search(
        rb"__LINE__|__builtin_LINE|source_location|#\s*line\b|\x60line\b|inspect\.|f_lineno|co_firstlineno",
        data,
    )
    for index, node in enumerate(tokens):
        start, end = node.start_byte, node.end_byte
        # Some grammars include CR, but not LF, in a line comment token.
        if node.type == "comment" and data[end - 1 : end + 1] == b"\r\n":
            end -= 1
        raw = data[start:end]
        gap = data[last:start]
        if options.formatting and options.strength == "deep" and node.type != "comment":
            if last and data[last - 1 : last] == b"\n" and b"\n" not in gap:
                aligned = _indent(b"\n" + gap, node, lang)[1:]
            else:
                aligned = _indent(gap, node, lang)
            spacing += int(aligned != gap)
            gap = aligned
        value = names.get(start, raw)
        if node.type == "comment":
            value = raw if start in protected else _comment(raw, options.comment_mode, data, tokens, index)
            if value != raw:
                comments += 1
            if not value:
                suffix = re.compile(rb"[ \t]*\r?\n").match(data, end)
                if (
                    compact
                    and suffix
                    and node.start_point.column <= len(gap)
                    and not data[start - node.start_point.column : start].strip()
                ):
                    # Remove the indentation and exactly one newline, preserving CRLF and unrelated blank lines.
                    removed.append(node.start_point.row + 1)
                    gap = gap.rstrip(b" \t")
                    end = suffix.end()
                elif data[end : end + 1] in {b"", b"\n", b"\r", b" ", b"\t"}:
                    gap = gap.rstrip(b" \t")
                elif not gap:
                    value = b" "
        elif options.formatting and previous and previous.type != "comment" and not gap.strip(b" \t"):
            if _needs_gap(previous, node, options.strength == "light") and gap != b" ":
                gap = b" "
                spacing += 1
        out.extend(gap)
        out.extend(value)
        last = end
        previous = node
    out.extend(data[last:])
    return bytes(out), names, comments, spacing, tuple(removed)


def style_source(raw: bytes, suffix: str, options: Options) -> Styled:
    lang = EXTENSIONS.get(suffix)
    if not lang:
        return Styled(raw, "unsupported")
    if len(raw) > MAX_SOURCE_BYTES:
        return Styled(raw, "limit")
    try:
        bom, codec = _encoding(raw, lang)
        payload = raw[len(bom) :]
        text = payload.decode(codec)
        if text.encode(codec) != payload or "\0" in text:
            raise UnsafeEdit("encoding")
        data = text.encode("utf-8")
        if lang == "cpp" and re.search(rb"\\\r?\n", data):
            raise UnsafeEdit("directive")
        parser = Parser(LANGUAGES[lang], timeout_micros=250_000)
        tokens, shape = _inspect(parser, data, lang)
        output, names, comments, spacing, removed_lines = _edit(data, tokens, lang, options)
        if output == data:
            return Styled(raw, encoding=codec)
        revised, after = _inspect(parser, output, lang)
        expected = [
            names.get(n.start_byte, data[n.start_byte : n.end_byte]) for n in tokens if n.type != "comment"
        ]
        actual = [output[n.start_byte : n.end_byte] for n in revised if n.type != "comment"]
        if shape != after or expected != actual:
            raise UnsafeEdit("validation")
        return Styled(
            bom + output.decode("utf-8").encode(codec),
            encoding=codec,
            renamed=len(set(names.values())),
            comments=comments,
            spacing=spacing,
            removed_lines=removed_lines,
        )
    except UnsafeEdit as exc:
        return Styled(raw, str(exc))
    except UnicodeError:
        return Styled(raw, "encoding")
    except (SyntaxError, ValueError, RecursionError, OverflowError):
        return Styled(raw, "syntax")
