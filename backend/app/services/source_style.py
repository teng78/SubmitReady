"""Bounded syntax-aware edits for individual source files, without executing code."""

from __future__ import annotations

import ast
import codecs
import re
from dataclasses import dataclass
from typing import Literal

from tree_sitter import Node, Parser

from app.services import refactor
from app.services.comment_context import COMMENT_NODES, repeats_statement
from app.services.naming import local_edits
from app.services.source_languages import BY_KEY, EXTENSIONS, grammar

_C_FAMILY = {"cpp", "c", "arduino", "cuda", "glsl", "hlsl", "ispc"}
MAX_SOURCE_BYTES = 512 * 1024


@dataclass(frozen=True)
class Options:
    strength: Literal["light", "standard", "deep"] = "standard"
    naming: bool = True
    comment_mode: Literal["keep", "shorten", "remove"] = "shorten"
    formatting: bool = True
    refactors: frozenset[str] = frozenset()


@dataclass(frozen=True)
class Styled:
    data: bytes
    reason: str = ""
    encoding: str = ""
    renamed: int = 0
    comments: int = 0
    spacing: int = 0
    removed_lines: tuple[int, ...] = ()
    refactors: tuple[tuple[int, str], ...] = ()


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
    "template_string",
    "regex",
    "regex_literal",
    "interpolated_string_expression",
    "line_string_literal",
    "multi_line_string_literal",
    "interpreted_string_literal",
    "verbatim_string_literal",
    "quoted_string",
    "raw_string",
    "string_value",
    "jsx_element",
    "jsx_self_closing_element",
    "jsx_fragment",
    "jsx_text",
    "heredoc",
    "heredoc_body",
    "nowdoc",
    "token_tree",
    "macro_invocation",
    "macro_definition",
    "documentation_comment",
    "raw_text",
    "script_element",
    "style_element",
    "cdata_section",
    "dollar_quoted_string",
    "attribute_item",
    "hash_bang_line",
}


def _inspect(
    parser: Parser, data: bytes, lang: str, initial_rules: frozenset[str] = frozenset()
) -> tuple[Node, list[Node], list[tuple[int, str]]]:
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
    if root.descendant_count > 60_000:
        raise UnsafeEdit("limit")
    if root.has_error and not (
        lang == "v" and initial_rules and refactor.verilog_concat_errors(root, data, initial_rules)
    ):
        raise UnsafeEdit("syntax")
    tokens = []
    shape = []
    stack = [(root, 0)]
    while stack:
        node, depth = stack.pop()
        if depth > 140:
            raise UnsafeEdit("limit")
        kind = node.type
        if lang == "go" and kind == "import_spec":
            # cgo reads the comment before a C import as source code.
            path = node.child_by_field_name("path")
            if path and data[path.start_byte : path.end_byte] in {b'"C"', b"`C`"}:
                raise UnsafeEdit("directive")
        # XML may wrap a leading comment in an otherwise empty prolog.
        trivia = lang == "xml" and kind == "prolog" and all(c.type == "Comment" for c in node.children)
        if kind not in COMMENT_NODES and not trivia:
            shape.append((depth, kind))
        opaque = (
            kind in COMMENT_NODES
            or kind in _OPAQUE
            or kind.startswith("preproc_")
            or kind.endswith("compiler_directive")
            or (lang in _C_FAMILY and kind == "argument_list")
        )
        if not node.child_count or opaque:
            # These grammars collapse consecutive newlines into one separator.
            # Keep it in the structural check but leave the original spacing in gaps.
            if lang in {"matlab", "dockerfile"} and kind == "\n":
                continue
            if node.end_byte > node.start_byte:
                tokens.append(node)
        else:
            stack.extend((child, depth + 1) for child in reversed(node.children))
    if lang == "py":
        ast.parse(data.decode("utf-8"))
    return root, tokens, shape


_KEEP = re.compile(
    r"copyright|licen[sc]e|SPDX|@preserve|coding\s*[:=]|type\s*:|noqa|nosec|pylint|pyright|mypy|"
    r"pragma|fmt\s*:|isort|ruff\s*:|clang-|NOLINT|IWYU|NOSONAR|verilator|synopsys|synthesis|"
    r"translate_(?:off|on)|full_case|parallel_case|cadence|altera|xilinx|suppress|coverage:|"
    r"@(?:ts-|flow|jsx|vite|license|param|return|deprecated|type|format|codegen|generated)|"
    r"eslint|tslint|prettier|webpack|istanbul|c8 ignore|biome-ignore|sourceMappingURL|__PURE__|"
    r"^//(?:go:|line\s|export\s)|^\s*//\s*\+build\b|code generated|#cgo|go:generate|"
    r"shellcheck|shfmt|frozen_string_literal|rubocop|^#(?:requires|region|endregion|nullable|line|pragma)|"
    r"^#\s*(?:syntax|escape|check|encoding)\s*[:=]|^--\s*(?:liquibase|changeset|name:)|"
    r"^<!--\s*(?:\[|#|!|@|ko\b|/ko|vue-|svelte-|prettier-|eslint)|^%\s*(?:!|#)|"
    r"doctest:|版权所有|许可证|授权协议",
    re.I,
)
_STEP = re.compile(
    r"^(?:(?:step\s*|步骤\s*)\d+\s*[:：.、)\-]\s*|第[一二三四五六七八九十\d]+步\s*[:：、]?\s*|"
    r"(?:here we|we will|we first|now we|next we)\s+|(?:这个函数用于|该函数用于|此函数用于|本函数用于|这里我们|接下来我们|首先我们|然后我们|接下来)[，,：: ]*)+",
    re.I,
)


_DELIMITERS = {"<!--": "-->", "/*": "*/", "(*": "*)", "{-": "-}", "<#": "#>"}
_LINE_MARKER = re.compile(r"//+|--+|#+|%+|;+|!|\"")
_PROTECTED_START = (
    b"#!",
    b"//!",
    b"/*!",
    b"/*+",
    b"///",
    b"/**",
    b"//#",
    b"//@",
    b"--!",
    b"--+",
    b"--[",
    b"#=",
    b"#|",
    b"#;",
    b"#[",
    b"(*!",
    b"{-#",
    b"##",
    b"%%",
)


def _comment(raw: bytes, mode: str, data: bytes, tokens: list[Node], index: int) -> bytes:
    if (
        mode == "keep"
        or (raw != b"/**/" and raw.startswith(_PROTECTED_START))
        or raw.rstrip().endswith(b"\\")
    ):
        return raw
    text = raw.decode("utf-8")
    if _KEEP.search(text):
        return raw
    # Only handle delimiters we can reconstruct exactly. Some parsers also
    # classify disabled expressions, pragmas and nested comments as trivia.
    marker = next((left for left in _DELIMITERS if text.startswith(left)), "")
    end = _DELIMITERS.get(marker, "")
    if end:
        if not text.endswith(end) or marker in text[len(marker) :]:
            return raw
    else:
        match = _LINE_MARKER.match(text)
        if not match or "\n" in text:
            return raw
        marker = match[0]
    if mode == "remove":
        return b"".join(re.findall(rb"\r\n|\n", raw))
    if "\n" in text:
        return raw
    body = text[len(marker) : -len(end) if end else None].strip()
    brief = _STEP.sub("", body).strip()
    if repeats_statement(brief, data, tokens, index):
        return b""
    if not brief or brief == body:
        return raw
    return (marker + " " + brief + (" " + end if end else "")).encode()


_BINARY = {
    "binary",
    "binary_op_expr",
    "binary_adding_operator",
    "additive_expression",
    "add_expression",
    "math_expression",
    "infix_expression",
    "AdditionOp",
    "multiplicative_expression",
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


def _extra_space(node: Node, data: bytes, light: bool) -> bool:
    parent = node.parent
    if not parent:
        return False
    if node.type in {"operator", "operator_identifier", "additive_operator"}:
        text = data[node.start_byte : node.end_byte]
        return (text == b"=" and parent.type == "assignment") or (
            not light and text in {b"+", b"-"} and parent.type in _BINARY
        )
    if node.type == "<-" and parent.type == "binary_operator":
        return True
    if node.type == "<=" and parent.type == "simple_concurrent_signal_assignment":
        return True
    return _spaced(node, light)


def _needs_gap(left: Node, right: Node, light: bool, lang: str, data: bytes) -> bool:
    a, b = left.type, right.type
    if lang in {"css", "scss"}:
        return bool(
            a == ":"
            and left.parent
            and left.parent.type == "declaration"
            and not data.startswith(b"--", left.parent.start_byte)
            and b not in {";", "}"}
        )
    if b in {";", ",", ")", "]"} or a in {"(", "["}:
        return False
    if lang not in {"cpp", "py", "v", "c"}:
        return a in {",", "comma"} or _extra_space(left, data, light) or _extra_space(right, data, light)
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
    if lang not in {"cpp", "c", "v"} or b"\n" not in gap or node.type.startswith("preproc_"):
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
    return prefix + b"\n" + b" " * (depth * (4 if lang in {"cpp", "c"} else 2))


def _license_blocks(data: bytes, tokens: list[Node]) -> set[int]:
    """Keep adjacent notice lines together even if only one mentions a license."""
    protected: set[int] = set()
    group: list[int] = []
    end = -1
    keep = False
    for token in tokens:
        if token.type not in COMMENT_NODES:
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
    formatting = options.formatting and BY_KEY[lang].support != "comments"
    if BY_KEY[lang].support == "naming" and options.naming and options.strength != "light":
        names = local_edits(tokens, data, lang, options.strength == "deep")
    protected = _license_blocks(data, tokens) if options.comment_mode != "keep" else set()
    out = bytearray()
    last = 0
    previous: Node | None = None
    comments = spacing = 0
    removed: list[int] = []
    # Removing entire lines changes source locations. Leave placeholders for line-sensitive code.
    compact = options.comment_mode == "shorten" and not refactor.line_sensitive(data)
    for index, node in enumerate(tokens):
        start, end = node.start_byte, node.end_byte
        # Some grammars include either CR or the entire newline in a comment.
        if node.type in COMMENT_NODES:
            if data[end - 1 : end] == b"\n":
                end -= 1
            if data[end - 1 : end + 1] == b"\r\n":
                end -= 1
        raw = data[start:end]
        gap = data[last:start]
        if formatting and options.strength == "deep" and node.type not in COMMENT_NODES:
            if last and data[last - 1 : last] == b"\n" and b"\n" not in gap:
                aligned = _indent(b"\n" + gap, node, lang)[1:]
            else:
                aligned = _indent(gap, node, lang)
            spacing += int(aligned != gap)
            gap = aligned
        value = names.get(start, raw)
        if node.type in COMMENT_NODES:
            value = raw if start in protected else _comment(raw, options.comment_mode, data, tokens, index)
            if not value and lang == "latex":
                # The percent sign also suppresses the line break.
                value = b"%"
            if value != raw:
                comments += 1
            if not value and lang not in {"html", "vue", "astro", "svelte", "xml"}:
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
        elif formatting and previous and previous.type not in COMMENT_NODES and not gap.strip(b" \t"):
            if _needs_gap(previous, node, options.strength == "light", lang, data) and gap != b" ":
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
        # The Vim grammar rejects CRLF. Normalize uniform Windows input for
        # parsing and restore it only after the validation pass.
        vim_crlf = lang == "vim" and "\r\n" in text and "\n" not in text.replace("\r\n", "")
        data = (text.replace("\r\n", "\n") if vim_crlf else text).encode("utf-8")
        if lang in _C_FAMILY and re.search(rb"\\\r?\n", data):
            raise UnsafeEdit("directive")
        parser = Parser(grammar(lang), timeout_micros=250_000)
        requested = options.refactors if options.strength != "light" else frozenset()
        root, tokens, shape = _inspect(parser, data, lang, requested)
        edits = refactor.plan(root, data, lang, requested, options.strength == "deep", _OPAQUE)
        if root.has_error and not edits:
            raise UnsafeEdit("syntax")
        if edits:
            candidate = refactor.apply(data, edits)
            revised_root, new_tokens, new_shape = _inspect(parser, candidate, lang)
            if not refactor.valid(data, candidate, tokens, new_tokens, revised_root, edits):
                raise UnsafeEdit("validation")
            data, tokens, shape = candidate, new_tokens, new_shape

        output, names, comments, spacing, removed_lines = _edit(data, tokens, lang, options)
        if output == data and not edits:
            return Styled(raw, encoding=codec)
        if output != data:
            _, revised, after = _inspect(parser, output, lang)
            expected = [
                names.get(n.start_byte, data[n.start_byte : n.end_byte])
                for n in tokens
                if n.type not in COMMENT_NODES
            ]
            actual = [output[n.start_byte : n.end_byte] for n in revised if n.type not in COMMENT_NODES]
            if shape != after or expected != actual:
                raise UnsafeEdit("validation")
        if edits:
            removed_lines = refactor.remap(edits, removed_lines)
        if vim_crlf:
            output = output.replace(b"\n", b"\r\n")
        return Styled(
            bom + output.decode("utf-8").encode(codec),
            encoding=codec,
            renamed=len(set(names.values())),
            comments=comments,
            spacing=spacing,
            removed_lines=removed_lines,
            refactors=tuple((edit.line, edit.rule) for edit in edits),
        )
    except UnsafeEdit as exc:
        return Styled(raw, str(exc))
    except UnicodeError:
        return Styled(raw, "encoding")
    except (SyntaxError, ValueError, RecursionError, OverflowError):
        return Styled(raw, "syntax")
