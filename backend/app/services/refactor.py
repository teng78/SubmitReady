"""Bounded, opt-in transformations on parsed statements.

Each match is a complete syntax node or adjacent statements in one block.
The caller reparses the candidate and verifies the untouched token stream.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from tree_sitter import Node

from app.services.comment_context import COMMENT_NODES

_JS = {"javascript", "typescript", "tsx"}
_TYPED = {"c", "cpp", "java", "csharp"}
_BRANCH = _JS | _TYPED | {"py", "go"}
RULES = {
    "inline": _BRANCH | {"kotlin", "swift", "rust"},
    "boolean": _BRANCH,
    "choice": _BRANCH - {"go"},
    "guards": _BRANCH - {"go"},
    "collect": {"py"},
    "update": _JS | _TYPED | {"go"},
    "range": {"py"},
    "slice": {"v"},
    "repeat": {"v"},
}
DEEP = {"choice", "guards", "collect"}
MAX_EDITS = 96
MAX_FRAGMENT = 768
_LINE_SENSITIVE = re.compile(
    rb"__LINE__|line!\s*\(|#line|__builtin_LINE|source_location|#\s*line\b|\x60line\b|inspect\.|f_lineno|co_firstlineno"
)
_NAME = rb"[A-Za-z_]\w{0,79}"
_ATOM = rb"(?:" + _NAME + rb"|-?\d{1,12})"
_EXPR = re.compile(_ATOM + rb"(?:[ \t]*[-+*/%][ \t]*" + _ATOM + rb")?")
_CONDITION = re.compile(
    rb"("
    + _ATOM
    + rb")(?:[ \t]+(is not|is|not in|in)[ \t]+("
    + _ATOM
    + rb")|[ \t]*(===|!==|==|!=|<=|>=|<|>)[ \t]*("
    + _ATOM
    + rb"))?"
)
_FUNCTIONS = {
    "function_definition",
    "function_declaration",
    "function_item",
    "method_declaration",
    "arrow_function",
}
_BLOCKS = {"compound_statement", "block", "statement_list", "statements", "statement_block"}
_RETURNS = {"return_statement", "jump_expression", "control_transfer_statement", "expression_statement"}
_DECLARATIONS = {
    "expression_statement",
    "declaration",
    "local_variable_declaration",
    "local_declaration_statement",
    "lexical_declaration",
    "short_var_declaration",
    "let_declaration",
    "property_declaration",
}
_DECL_PREFIX = {
    "py": rb"",
    "go": rb"",
    "kotlin": rb"val\s+",
    "swift": rb"let\s+",
    "rust": rb"let\s+",
    **dict.fromkeys(_JS, rb"(?:let|const)\s+"),
    **dict.fromkeys(_TYPED, rb"(?:(?:const|final)\s+)?(?:int|long)\s+"),
}


def available(lang: str) -> list[str]:
    return [rule for rule, languages in RULES.items() if lang in languages]


def line_sensitive(data: bytes) -> bool:
    return bool(_LINE_SENSITIVE.search(data))


@dataclass(frozen=True)
class Edit:
    start: int
    end: int
    replacement: bytes
    line: int
    removed: int
    rule: str


def _raw(node: Node, data: bytes) -> bytes:
    return data[node.start_byte : node.end_byte].rstrip()


def _body(block: Node) -> Node | None:
    parent = block.parent
    if parent and block.type in {"statement_list", "statements"}:
        parent = parent.parent
    return parent if parent and parent.type in _FUNCTIONS else None


def _integer_signature(function: Node, data: bytes) -> tuple[bytes, set[bytes]] | None:
    """Only simple by-value integer parameters. No pointers, templates or overloaded operators."""
    body = function.child_by_field_name("body")
    if not body or body.start_byte - function.start_byte > MAX_FRAGMENT:
        return None
    header = data[function.start_byte : body.start_byte].strip()
    signature = re.fullmatch(
        rb"(?:(?:static|public|private|protected|inline|final)\s+)*(int|long|bool|boolean)\s+"
        + _NAME
        + rb"\s*\(([^()]*)\)",
        header,
    )
    if not signature:
        return None
    names = set()
    for argument in signature[2].split(b","):
        if not argument.strip():
            continue
        parameter = re.fullmatch(rb"(?:const\s+|final\s+)?(?:int|long)\s+(" + _NAME + rb")", argument.strip())
        if not parameter:
            return None
        names.add(parameter[1])
    return signature[1], names


def _inline(block: Node, data: bytes, lang: str) -> tuple[Node, Node, bytes] | None:
    function = _body(block)
    if not function or block.named_child_count > 10 or block.end_byte - block.start_byte > 2048:
        return None
    statements = [c for c in block.named_children if c.type not in COMMENT_NODES]
    if len(statements) != 2:
        return None
    first, last = statements
    if first.type not in _DECLARATIONS or last.type not in _RETURNS:
        return None
    if data[first.end_byte : last.start_byte].strip(b" \t\r\n;"):
        return None
    assign = rb":=" if lang == "go" else rb"="
    match = re.fullmatch(
        rb"(" + _DECL_PREFIX[lang] + rb")(" + _NAME + rb")[ \t]*" + assign + rb"[ \t]*([^;\r\n]+);?",
        _raw(first, data),
    )
    if not match:
        return None
    prefix, name, rhs = match.groups()
    rhs = rhs.strip()
    result = re.fullmatch(rb"return[ \t]+" + re.escape(name) + rb"(;?)", _raw(last, data))
    if not result or not _EXPR.fullmatch(rhs) or name in re.findall(_NAME, rhs):
        return None
    if lang in _TYPED:
        signature = _integer_signature(function, data)
        if not signature or prefix.split()[-1] != signature[0]:
            return None
        if not set(re.findall(_NAME, rhs)) <= signature[1]:
            return None
    if lang in {"rust", "swift", "kotlin", "go"}:
        # Limit type inference to primitive parameters in these grammars.
        brace = block.parent if block.type in {"statement_list", "statements"} else block
        if not brace or brace.start_byte - function.start_byte > MAX_FRAGMENT:
            return None
        if not _simple_header(lang, data[function.start_byte : brace.start_byte], rhs):
            return None
    if lang == "py" and (name.startswith(b"__") or b"\\" in rhs):
        return None
    return first, last, b"return " + rhs + result[1]


def _simple_header(lang: str, head: bytes, rhs: bytes) -> bool:
    match = re.fullmatch(
        rb"(?:pub\s+)?(?:func|fun|fn)\s+"
        + _NAME
        + rb"\s*\(([^()]*)\)\s*(?:->|:)?\s*(int|Int|i32|i64|u32|u64)\s*\{?\s*",
        head,
    )
    if not match:
        return False
    names = set()
    for arg in match[1].split(b","):
        arg = arg.strip()
        if lang == "go":
            binding = re.fullmatch(rb"(" + _NAME + rb")(?:\s+int)?", arg)
        else:
            binding = re.fullmatch(rb"(?:_\s+)?(" + _NAME + rb")\s*:\s*" + match[2], arg)
        if not binding:
            return False
        names.add(binding[1])
    return set(re.findall(_NAME, rhs)) <= names


def _collect(block: Node, data: bytes, shorten_range: bool) -> tuple[Node, Node, bytes] | None:
    """The iterator cannot leak if the loop and return make up the whole function."""
    if block.named_child_count != 3 or block.end_byte - block.start_byte > MAX_FRAGMENT or not _body(block):
        return None
    init, loop, last = block.named_children
    if init.type != "expression_statement" or loop.type != "for_statement" or last.type != "return_statement":
        return None
    if not _raw(loop, data).startswith(b"for"):
        return None
    target = re.fullmatch(rb"(" + _NAME + rb")\s*=\s*\[\s*\]", _raw(init, data))
    iterator = loop.child_by_field_name("left")
    source = loop.child_by_field_name("right")
    body = loop.child_by_field_name("body")
    if not target or not iterator or not source or not body or loop.named_child_count != 3:
        return None
    name = target[1]
    var = _raw(iterator, data)
    seq = _raw(source, data)
    if not re.fullmatch(_NAME, var) or var in {name, b"range"} or name == b"range":
        return None
    if source.type == "identifier":
        params = block.parent.child_by_field_name("parameters") if block.parent else None
        if (
            not params
            or seq in (name, var)
            or not any(arg.type == "identifier" and _raw(arg, data) == seq for arg in params.named_children)
        ):
            return None
    elif not re.fullmatch(rb"range\([ \t]*" + _ATOM + rb"(?:[ \t]*,[ \t]*" + _ATOM + rb"){0,2}[ \t]*\)", seq):
        return None
    if name in re.findall(_NAME, seq) or not re.fullmatch(rb"return\s+" + name, _raw(last, data)):
        return None
    append = re.fullmatch(name + rb"\.append\([ \t]*([^()\r\n]+)\)", _raw(body, data))
    if not append:
        return None
    expr = append[1].strip()
    if not _EXPR.fullmatch(expr) or set(re.findall(_NAME, expr)) != {var}:
        return None
    if shorten_range:
        seq = _short_range(source, data) or seq
    return init, last, b"return [" + expr + b" for " + var + b" in " + seq + b"]"


def _only_return(node: Node, data: bytes) -> bytes | None:
    while node.type in _BLOCKS or node.type == "else_clause":
        if node.named_child_count != 1:
            return None
        node = node.named_children[0]
    if node.type != "return_statement":
        return None
    match = re.fullmatch(rb"return[ \t]+(" + _ATOM + rb");?", _raw(node, data))
    return match[1] if match else None


def _test(node: Node, data: bytes) -> bytes | None:
    condition = node.child_by_field_name("condition")
    if not condition:
        return None
    raw = _raw(condition, data)
    if raw.startswith(b"(") and raw.endswith(b")"):
        raw = raw[1:-1].strip()
    return raw if _CONDITION.fullmatch(raw) else None


def _branch(
    node: Node, data: bytes, lang: str, rules: set[str], builtin_bool: bool
) -> tuple[Node, bytes, str] | None:
    block = node.parent
    if not block or block.type not in _BLOCKS or node.end_byte - node.start_byte > MAX_FRAGMENT:
        return None
    condition = _test(node, data)
    yes = node.child_by_field_name("consequence")
    alt = node.child_by_field_name("alternative")
    if not condition or not yes or (lang == "go" and node.child_by_field_name("initializer")):
        return None
    if lang == "cpp" and (b"constexpr" in _raw(node, data) or b"consteval" in _raw(node, data)):
        return None
    if lang == "py" and node.named_child_count != (3 if alt else 2):
        return None
    if not alt and "guards" in rules and yes.type in _BLOCKS and yes.named_child_count == 1:
        nested = yes.named_children[0]
        if nested.type == "if_statement" and nested.named_child_count == 2:
            inner = _test(nested, data)
            body = nested.child_by_field_name("consequence")
            value = _only_return(body, data) if body else None
            if inner and value and lang != "py":
                if lang in _TYPED:
                    parent = _body(block)
                    sig = _integer_signature(parent, data) if parent else None
                    if not sig or not set(re.findall(_NAME, condition + b" " + inner)) <= sig[1]:
                        return None
                return node, b"if ((" + condition + b") && (" + inner + b")) return " + value + b";", "guards"
            if inner and body and value and nested.start_point.row > node.start_point.row:
                indent = data[data.rfind(b"\n", node.start_byte, nested.start_byte) + 1 : nested.start_byte]
                if not indent.strip():
                    newline = b"\r\n" if b"\r\n" in _raw(node, data) else b"\n"
                    return (
                        node,
                        b"if ("
                        + condition
                        + b") and ("
                        + inner
                        + b"):"
                        + newline
                        + indent
                        + _raw(body, data),
                        "guards",
                    )
    end = node if alt else node.next_named_sibling
    if (
        not end
        or end.end_byte - node.start_byte > MAX_FRAGMENT
        or (not alt and end.type != "return_statement")
    ):
        return None
    a, b = _only_return(yes, data), _only_return(alt or end, data)
    if not a or not b or a == b:
        return None
    test = _CONDITION.fullmatch(condition)
    assert test
    comparison = bool(test[4] or test[2])
    if lang == "go" and (not comparison or re.search(rb"\b(?:true|false)\b", condition)):
        return None
    if lang in _TYPED:
        function = _body(block)
        signature = _integer_signature(function, data) if function else None
        if not signature or not set(re.findall(_NAME, condition)) <= signature[1]:
            return None
        if not comparison and lang in {"java", "csharp"}:
            return None
    truth, falsehood = (b"True", b"False") if lang == "py" else (b"true", b"false")
    if lang == "c" and {a, b} == {b"1", b"0"}:
        truth, falsehood = b"1", b"0"
    if {a, b} == {truth, falsehood}:
        if "boolean" not in rules:
            return None
        rule = "boolean"
        if a == falsehood:
            expr = (b"not (" if lang == "py" else b"!(") + condition + b")"
        elif lang == "py" and not test[2]:
            if not builtin_bool:
                return None
            expr = b"bool(" + condition + b")"
        elif not comparison and lang in _JS | {"c", "cpp"}:
            expr = b"!!(" + condition + b")"
        else:
            expr = condition
    elif "choice" in rules:
        if lang in _TYPED:
            if not signature or signature[0] not in {b"int", b"long"}:
                return None
            if not set(re.findall(_NAME, a + b" " + b)) <= signature[1]:
                return None
        rule = "choice"
        expr = (
            a + b" if " + condition + b" else " + b if lang == "py" else condition + b" ? " + a + b" : " + b
        )
    else:
        return None
    semi = b"" if lang in {"py", "go"} else b";"
    return end, b"return " + expr + semi, rule


def _counter(node: Node, data: bytes, lang: str) -> bytes | None:
    parent = node.parent
    if not parent or parent.type not in {"for_statement", "for_clause"}:
        return None
    if (parent.child_by_field_name("update") or parent.child_by_field_name("increment")) != node:
        return None
    init = parent.child_by_field_name("initializer") or parent.child_by_field_name("init")
    if not init or init.end_byte - init.start_byte > 128:
        return None
    match = re.fullmatch(rb"(" + _NAME + rb")\s*=\s*\1\s*([+-])\s*(\d{1,8})", _raw(node, data))
    if not match:
        return None
    prefix = rb"(?:let|var)\s+" if lang in _JS else rb"(?:int|long)\s+"
    declaration = prefix + match[1] + rb"\s*=\s*\d+;?"
    if lang == "go":
        declaration = match[1] + rb"\s*:=\s*\d+"
    if re.fullmatch(declaration, _raw(init, data)):
        return match[1] + b" " + match[2] + b"= " + match[3]
    return None


def _short_range(node: Node, data: bytes) -> bytes | None:
    if (
        not node.parent
        or node.parent.type != "for_statement"
        or node.parent.child_by_field_name("right") != node
    ):
        return None
    match = re.fullmatch(
        rb"range\(\s*(" + _ATOM + rb")\s*,\s*(" + _ATOM + rb")\s*(,\s*1\s*)?\)", _raw(node, data)
    )
    if not match or (match[1] != b"0" and not match[3]):
        return None
    args = match[2] if match[1] == b"0" else match[1] + b", " + match[2]
    return b"range(" + args + b")"


def _wires(node: Node, data: bytes, rules: set[str]) -> tuple[bytes, str] | None:
    match = re.fullmatch(rb"(" + _NAME + rb"\s*=\s*)\{([^{}]+)\}", _raw(node, data))
    if not match:
        return None
    pieces = [s.strip() for s in match[2].split(b",")]
    if not 2 <= len(pieces) <= 64:
        return None
    if (
        "repeat" in rules
        and len(set(pieces)) == 1
        and re.fullmatch(rb"(?:" + _NAME + rb"(?:\[\d{1,6}\])?|1'[bB][01xXzZ])", pieces[0])
    ):
        return match[1] + b"{" + str(len(pieces)).encode() + b"{" + pieces[0] + b"}}", "repeat"
    if "slice" not in rules:
        return None
    bus = b""
    high = low = 0
    for piece in pieces:
        part = re.fullmatch(rb"(" + _NAME + rb")\[(\d{1,6})(?::(\d{1,6}))?\]", piece)
        if not part:
            return None
        upper, lower = int(part[2]), int(part[3] or part[2])
        if upper < lower or (bus and (bus != part[1] or upper != low - 1)):
            return None
        if not bus:
            bus, high = part[1], upper
        low = lower
    # Require a known descending packed input. Unpacked arrays and ascending
    # vectors use different indexing semantics.
    module = node.parent
    for kind in ("list_of_net_assignments", "continuous_assign", "module_or_generate_item"):
        if not module or module.type != kind:
            return None
        module = module.parent
    if not module or module.type != "module_declaration":
        return None
    header = module.named_child(1)
    if not header or header.type != "module_ansi_header" or header.end_byte - header.start_byte > 4096:
        return None
    if re.search(rb"//|/\*|\\", _raw(header, data)):
        return None
    declared = re.search(
        rb"\binput\s+(?:(?:wire|logic|signed)\s+)*\[(\d{1,6}):(\d{1,6})\]\s*" + bus + rb"\s*(?=,|\))",
        _raw(header, data),
    )
    if not declared or not int(declared[1]) >= high > low >= int(declared[2]):
        return None
    return match[1] + bus + b"[%d:%d]" % (high, low), "slice"


def verilog_concat_errors(root: Node, data: bytes, requested: frozenset[str]) -> bool:
    """Recognize a parser ambiguity only on complete, rewritable net assignments.

    tree-sitter-verilog can parse {a[3],a[2]} as an lvalue missing a
    postfix ++. The final tree must always parse without recovery.
    """
    pending = [root]
    while pending:
        node = pending.pop()
        if node.is_error or node.is_missing:
            return False
        if node.type == "net_assignment":
            if node.end_byte - node.start_byte > MAX_FRAGMENT or not _wires(node, data, set(requested)):
                return False
            error = node
            while not error.is_missing:
                children = [child for child in error.children if child.has_error]
                if len(children) != 1 or error.is_error:
                    return False
                error = children[0]
            if error.type != "++" or error.start_byte != node.end_byte:
                return False
        else:
            pending.extend(child for child in node.children if child.has_error)
    return True


def plan(
    root: Node, data: bytes, lang: str, requested: frozenset[str], deep: bool, opaque: set[str]
) -> list[Edit]:
    rules = set(available(lang)).intersection(requested)
    if not deep:
        rules -= DEEP
    if not rules or line_sensitive(data):
        return []
    if lang in {"c", "cpp", "csharp"} and re.search(rb"(?m)^[ \t]*#(?!\s*include\b)", data):
        return []
    if lang == "v" and b"\x60" in data:
        return []
    if lang in _JS | {"py"} and re.search(
        rb"\b(?:eval|exec|locals|globals|vars|nonlocal|global|with|__builtins__)\b|import\s+\*|\\u", data
    ):
        return []
    # If the builtin name occurs anywhere except an ordinary call, it may be shadowed.
    builtin_bool = (
        not re.search(rb"\bbool\b", re.sub(rb"->[ \t]*bool[ \t]*:", b":", data)) if lang == "py" else False
    )
    if re.search(rb"\brange\b(?![ \t]*\()|\b(?:def|class)\s+range\b", data):
        rules -= {"range", "collect"}
    if lang == "go" and re.search(
        rb"\b(?:true|false)\b", re.sub(rb"\breturn[ \t]+(?:true|false)\b", b"", data)
    ):
        rules.discard("boolean")
    edits: list[Edit] = []
    pending = [root]
    while pending and len(edits) < MAX_EDITS:
        node = pending.pop()
        kind = node.type
        if (
            kind in opaque
            or (lang in {"cpp", "c"} and kind == "argument_list")
            or kind in COMMENT_NODES
            or kind.startswith("preproc_")
            or kind.endswith("compiler_directive")
        ):
            continue
        if edits and node.start_byte < edits[-1].end:
            continue
        start = end = node
        new = None
        rule = ""
        if kind in _BLOCKS:
            pair = _inline(node, data, lang) if "inline" in rules else None
            rule = "inline"
            if not pair and "collect" in rules:
                pair = _collect(node, data, "range" in rules)
                rule = "collect"
            if pair:
                start, end, new = pair
        elif kind == "if_statement" and rules.intersection({"boolean", "choice", "guards"}):
            branch = _branch(node, data, lang, rules, builtin_bool)
            if branch:
                end, new, rule = branch
        elif node.end_byte - node.start_byte <= MAX_FRAGMENT:
            if kind == "call" and "range" in rules:
                new, rule = _short_range(node, data), "range"
            elif kind in {"assignment_expression", "assignment_statement"} and "update" in rules:
                new, rule = _counter(node, data, lang), "update"
            elif kind == "net_assignment":
                wire = _wires(node, data, rules)
                if wire:
                    new, rule = wire
        if new:
            a, b = start.start_byte, end.end_byte
            raw = data[a:b].rstrip()
            b = a + len(raw)
            tail = data[b : b + MAX_FRAGMENT].split(b"\n", 1)[0].lstrip()
            if (
                not re.search(rb"#|//|/\*|\\|\x60", raw)
                and not tail.startswith((b"#", b"//", b"/*"))
                and len(raw) <= MAX_FRAGMENT
            ):
                removed = raw.count(b"\n") - new.count(b"\n")
                edits.append(Edit(a, b, new, start.start_point.row + 1, removed, rule))
                continue
        pending.extend(reversed(node.named_children))
    return edits


def apply(data: bytes, edits: list[Edit]) -> bytes:
    out = bytearray()
    last = 0
    for edit in edits:
        out.extend(data[last : edit.start])
        out.extend(edit.replacement)
        last = edit.end
    out.extend(data[last:])
    return bytes(out)


def _outside(data: bytes, tokens: list[Node], spans: list[tuple[int, int]]) -> list[tuple[str, bytes]]:
    index = 0
    result = []
    for token in tokens:
        while index < len(spans) and spans[index][1] <= token.start_byte:
            index += 1
        if index < len(spans) and spans[index][0] < token.end_byte:
            if (
                token.start_byte < spans[index][0]
                or token.end_byte > spans[index][1]
                or token.type in COMMENT_NODES
            ):
                raise ValueError("edit crosses a token boundary or a comment")
            continue
        result.append((token.type, data[token.start_byte : token.end_byte]))
    return result


def valid(
    data: bytes, candidate: bytes, before: list[Node], after: list[Node], root: Node, edits: list[Edit]
) -> bool:
    shift = 0
    spans = []
    allowed = {
        "range": {"call"},
        "guards": {"if_statement"},
        "update": {"assignment_expression", "augmented_assignment_expression", "assignment_statement"},
        "slice": {"net_assignment"},
        "repeat": {"net_assignment"},
    }
    for edit in edits:
        start = edit.start + shift
        end = start + len(edit.replacement)
        node = root.descendant_for_byte_range(start, end)
        if not node or node.type not in allowed.get(edit.rule, _RETURNS):
            return False
        if node.start_byte != start or _raw(node, candidate) != edit.replacement:
            return False
        spans.append((start, end))
        shift = end - edit.end
    return _outside(data, before, [(e.start, e.end) for e in edits]) == _outside(candidate, after, spans)


def remap(edits: list[Edit], comments: tuple[int, ...]) -> tuple[int, ...]:
    """Map second-pass deletions back to the uploaded file in linear time."""
    removed = [n for e in edits for n in range(e.line + 1, e.line + e.removed + 1)]
    shift = 0
    result = []
    for line in comments:
        while shift < len(removed) and removed[shift] <= line + shift:
            shift += 1
        result.append(line + shift)
    return tuple(sorted(removed + result))
