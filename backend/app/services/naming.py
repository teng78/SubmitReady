"""Plan local-only identifier edits. Ambiguous bindings are kept verbatim."""

from __future__ import annotations

import re
from collections import Counter, defaultdict

from tree_sitter import Node

# Match common snake_case and camelCase spellings without changing the public API.
_ALIASES = {
    "currentindex": "i",
    "loopindex": "i",
    "arraylength": "n",
    "arraysize": "n",
    "temporaryvariable": "tmp",
    "temporaryvalue": "tmp",
    "tempvalue": "tmp",
    "finalresult": "ans",
    "resultvalue": "res",
    "returnvalue": "res",
    "leftboundary": "left",
    "rightboundary": "right",
    "inputarray": "arr",
    "maximumvalue": "mx",
    "minimumvalue": "mn",
    "maxvalue": "mx",
    "minvalue": "mn",
    "isvisited": "vis",
    "currentvalue": "cur",
    "previousvalue": "prev",
    "totalcount": "cnt",
    "elementcount": "cnt",
    "elementindex": "idx",
    "totalsum": "total",
    "runningtotal": "total",
    "accumulatedsum": "acc",
    "sumvalue": "total",
    "currentnode": "node",
    "currentposition": "pos",
    "currentcharacter": "ch",
    "currentnumber": "num",
    "inputstring": "text",
    "outputstring": "out",
    "resultstring": "res",
    "resultarray": "res",
}
_SCOPES = {
    "py": {"function_definition"},
    "cpp": {"function_definition"},
    "v": {"function_body_declaration", "task_body_declaration", "seq_block"},
}
# Strings, macro invocations and reflection can consume a spelling, not just its value.
_UNSAFE = {
    "py": rb"\b(?:locals|globals|vars|eval|exec|dir|lambda|global|nonlocal|class|match|__code__|_getframe|currentframe|f_locals)\b",
    "cpp": rb"(?m)^\s*#\s*(?!include\b)\w|\\\r?\n|\b(?:asm|__asm|class|struct|template|union|decltype)\b|\[[^\[\]\n]*\]\s*(?:\(|\{)",
    "v": rb"\x60(?!timescale\b)|\\|\$[a-zA-Z_]|\.\*",
}
_FORBIDDEN_PARENTS = {
    "import_statement",
    "import_from_statement",
    "attribute",
    "keyword_argument",
    "default_parameter",
    "parameters",
    "typed_parameter",
    "field_expression",
    "qualified_identifier",
    "parameter_declaration",
    "preproc_arg",
    "port_identifier",
    "function_identifier",
    "hierarchical_identifier",
    "named_port_connection",
}


def _scope(node: Node, lang: str) -> Node | None:
    current = node.parent
    block = None
    while current is not None:
        if current.type in _FORBIDDEN_PARENTS:
            return None
        if lang == "cpp" and current.type in {"argument_list", "lambda_expression"}:
            return None
        if lang == "v" and current.type == "seq_block":
            block = block or current
        elif current.type in _SCOPES[lang]:
            return current
        current = current.parent
    return block


def _binding(node: Node, lang: str, scope: Node) -> bool:
    parent = node.parent
    if not parent:
        return False
    if lang == "py":
        return parent.type in {"assignment", "for_statement"} and parent.child_by_field_name("left") == node
    if lang == "cpp":
        decl = parent.parent if parent.type == "init_declarator" else parent
        return bool(
            decl
            and decl.type == "declaration"
            and (
                decl.parent == scope.child_by_field_name("body")
                or (
                    decl.parent
                    and decl.parent.type == "for_statement"
                    and decl.parent.child_by_field_name("initializer") == decl
                )
            )
            and parent.child_by_field_name("declarator") == node
        )
    return parent.type == "variable_decl_assignment" and parent.named_children[0] == node


def _shorten(original: bytes, deep: bool) -> bytes | None:
    name = original.decode("ascii")
    alias = _ALIASES.get(name.replace("_", "").lower())
    if alias:
        return alias.encode()
    if deep and len(name) >= 12:
        # A quantity already names a value. Keep its qualifiers, case and units.
        stem = re.fullmatch(
            r"([a-z][A-Za-z0-9_]*(?:_score|_price|_cost|_weight|_amount|_distance|_duration))_value"
            r"|([a-z][A-Za-z0-9]*(?:Score|Price|Cost|Weight|Amount|Distance|Duration))Value",
            name,
        )
        if stem:
            return (stem[1] or stem[2]).encode()
    return None


# For additional grammars, start with a deliberately narrow, auditable pattern:
# a single local declaration followed immediately by a direct return of that name.
_LOCAL_DECL = {
    "java": "local_variable_declaration",
    "javascript": "lexical_declaration",
    "typescript": "lexical_declaration",
    "tsx": "lexical_declaration",
    "go": "short_var_declaration",
    "rust": "let_declaration",
    "csharp": "local_declaration_statement",
    "kotlin": "property_declaration",
    "swift": "property_declaration",
}
_LOCAL_CONTAINERS = {"block", "statement_block", "statements", "statement_list"}


def _returned_local(nodes: list[Node], lang: str, source: bytes) -> bool:
    if len(nodes) != 2:
        return False
    binding, use = nodes
    declaration = binding.parent
    while declaration and declaration.type in {
        "variable_declarator",
        "variable_declaration",
        "expression_list",
        "pattern",
    }:
        declaration = declaration.parent
    if not declaration or declaration.type != _LOCAL_DECL[lang]:
        return False
    block = declaration.parent
    if not block or block.type not in _LOCAL_CONTAINERS:
        return False
    statement = declaration.next_named_sibling
    if not statement or statement.type not in {
        "return_statement",
        "expression_statement",
        "jump_expression",
        "control_transfer_statement",
    }:
        return False
    if not (statement.start_byte <= use.start_byte and use.end_byte <= statement.end_byte):
        return False
    # Exclude destructuring, properties, types, delegates, closures and references
    # inside the initializer. Do not rename an imported symbol on the RHS.
    head = source[declaration.start_byte : binding.start_byte].strip()
    if lang == "go":
        if head:
            return False
    elif not re.fullmatch(
        rb"(?:final\s+)?(?:let|var|const|val|int|long|float|double|short|bool|boolean|string|String|auto)",
        head,
    ):
        return False
    rest = source[binding.end_byte : declaration.end_byte].strip()
    return (
        bool(re.fullmatch(rb"(?::=|=)\s*[\w$]+(?:\s*[-+*/%]\s*[\w$]+)?\s*;?", rest))
        and source[statement.start_byte : use.start_byte].strip() == b"return"
        and source[use.end_byte : statement.end_byte].strip() in {b"", b";"}
    )


def local_edits(tokens: list[Node], source: bytes, lang: str, deep: bool) -> dict[int, bytes]:
    if lang == "c":
        lang = "cpp"
    if lang in _LOCAL_DECL:
        if re.search(rb"\b(?:eval|with|nameof|reflection|dynamic|Function)\b|\\u|#(?:if|define)", source):
            return {}
    elif lang not in _UNSAFE or re.search(_UNSAFE[lang], source):
        return {}
    identifier = "simple_identifier" if lang in {"v", "swift", "kotlin"} else "identifier"
    # Count lexical occurrences too: hidden uses inside formatted strings, directives
    # or other scopes disqualify a name. Avoid a whole-file search per candidate.
    words = Counter(re.findall(rb"[A-Za-z_]\w*", source))
    groups: dict[bytes, list[Node]] = defaultdict(list)
    for node in tokens:
        if node.type == identifier:
            spelling = source[node.start_byte : node.end_byte]
            if len(spelling) >= 6 and re.fullmatch(rb"[a-z][a-zA-Z0-9_]*", spelling):
                groups[spelling].append(node)

    taken = set(words)
    edits: dict[int, bytes] = {}
    for old, nodes in groups.items():
        if len(nodes) != words[old]:
            continue
        new = _shorten(old, deep)
        if not new or new in taken:
            continue
        if lang in _LOCAL_DECL:
            if _returned_local(nodes, lang, source):
                taken.add(new)
                edits.update((node.start_byte, new) for node in nodes)
            continue
        scope = _scope(nodes[0], lang)
        if not scope or not _binding(nodes[0], lang, scope):
            continue
        if any(_scope(node, lang) != scope for node in nodes[1:]):
            continue
        if lang == "cpp":
            # A for-init declaration is visible only up to the end of that loop.
            parent = nodes[0].parent
            decl = parent.parent if parent and parent.type == "init_declarator" else parent
            owner = decl.parent if decl else None
            if owner and owner.type == "for_statement" and nodes[-1].end_byte > owner.end_byte:
                continue
        if lang == "py":
            body = scope.child_by_field_name("body")
            if not body or b"def " in source[body.start_byte : body.end_byte]:
                continue
        if lang != "py" and any(
            n.parent
            and (
                n.parent.child_by_field_name("declarator") == n
                or n.parent.type in {"variable_decl_assignment", "net_decl_assignment"}
            )
            for n in nodes[1:]
        ):
            continue
        taken.add(new)
        edits.update((node.start_byte, new) for node in nodes)
    return edits
