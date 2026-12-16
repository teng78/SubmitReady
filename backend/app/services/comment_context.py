"""Recognize short comments that literally repeat a nearby, parsed statement."""

from __future__ import annotations

import re

from tree_sitter import Node

COMMENT_NODES = {
    "comment",
    "Comment",
    "line_comment",
    "block_comment",
    "multiline_comment",
    "comment_line",
    "js_comment",
    "single_line_comment",
}
_STATEMENTS = {
    "lexical_declaration",
    "local_variable_declaration",
    "variable_declaration",
    "short_var_declaration",
    "let_declaration",
    "local_declaration_statement",
    "property_declaration",
    "val_definition",
    "jump_expression",
    "control_transfer_statement",
    "assignment",
    "assignment_statement",
    "const_declaration",
    "var_declaration",
    "simple_concurrent_signal_assignment",
    "Statement",
    "return_statement",
    "expression_statement",
    "declaration",
    "continuous_assign",
    "blocking_assignment",
    "nonblocking_assignment",
}
_NAME = r"\$?[A-Za-z_]\w*"
_VALUE = rf"(?:{_NAME}|\d+)"
_BINARY = re.compile(
    rf"(?:(?:return\s+)|(?:(?:assign|int|long|short|float|double|auto|unsigned|size_t|const|let|var|local|val|final)\s+)?{_NAME}\s*(?:=|<=|:=|<-)\s*)"
    rf"({_VALUE})\s*([+^])\s*({_VALUE})"
)
_SUM = re.compile(
    r"(?:计算|求|返回)?(?:两(?:个)?(?:整|浮点)?数(?:的|之)?和|两(?:个)?数相加|总和|加法)|"
    r"(?:计算|求)?(?:两数|两个数)(?:的)?加法|相加|求和|"
    r"(?:(?:compute|calculate|find|return) (?:the )?)?sum(?: of (?:the )?(?:two )?(?:numbers|integers|values))?|"
    r"add(?: the)?(?: two)? (?:numbers|integers|values)",
    re.I,
)
_RESULT = r"(?:result|ans|res|sum|total|final_result|finalResult|out|value)"
_COUNTER = r"(?:count|cnt|counter|total_count|totalCount)"


def _simple_body(function: Node, data: bytes) -> Node | None:
    """Accept a return expression, or one assignment and a return of that variable."""
    body = function.child_by_field_name("body")
    if not body or body.child_count > 4:
        return None
    statements = body.named_children
    if len(statements) == 1 and statements[0].type == "return_statement":
        return statements[0]
    if len(statements) != 2 or statements[1].type != "return_statement":
        return None
    first, last = statements
    if last.end_byte - first.start_byte > 256:
        return None
    name = re.fullmatch(rb"return\s+([A-Za-z_]\w*)\s*;?", data[last.start_byte : last.end_byte])
    if name and re.search(rb"\b" + name[1] + rb"\s*=", data[first.start_byte : first.end_byte]):
        return first
    return None


def _neighbor(data: bytes, tokens: list[Node], index: int) -> str:
    """Use the previous statement for trailing comments, the next one for leading comments."""
    comment = tokens[index]
    left = tokens[index - 1] if index else None
    trailing = (
        left is not None and left.end_point.column > 0 and left.end_point.row == comment.start_point.row
    )
    if trailing:
        node = left
    elif index + 1 < len(tokens) and tokens[index + 1].start_point.row <= comment.end_point.row + 1:
        node = tokens[index + 1]
    else:
        return ""
    if node is None or node.type in COMMENT_NODES:
        return ""
    while node and node.type not in _STATEMENTS:
        if node.type in {
            "function_definition",
            "function_declaration",
            "method_declaration",
            "function_item",
        }:
            if trailing or node.start_byte != tokens[index + 1].start_byte:
                return ""
            node = _simple_body(node, data)
            break
        node = node.parent
    if node is None or node.end_byte - node.start_byte > 200 or node.start_point.row != node.end_point.row:
        return ""
    # Never classify a token embedded in an expression as a comment on that statement.
    if (trailing and node.end_byte > comment.start_byte) or (
        not trailing and node.start_byte < comment.end_byte
    ):
        return ""
    return data[node.start_byte : node.end_byte].decode().strip().removesuffix(";").rstrip()


def repeats_statement(brief: str, data: bytes, tokens: list[Node], index: int) -> bool:
    if len(brief) > 100:
        return False
    label = " ".join(brief.rstrip("。.!！").split())
    code = _neighbor(data, tokens, index)
    if not code or not label:
        return False
    binary = _BINARY.fullmatch(code)
    if binary:
        a, operator, b = binary.groups()
        if operator == "^":
            return label.lower() in {"xor", "按位异或", "异或", "异或操作"}
        if _SUM.fullmatch(label):
            return True
        if b == "1" and label.lower() in {"add one", "add 1", "加一", "加1"}:
            return True
        # Explicit operands in a comment must refer to these exact identifiers.
        compact = label.replace(" ", "")
        return compact in {
            f"计算{a}和{b}的和",
            f"求{a}和{b}的和",
            f"{a}和{b}相加",
            f"计算{a}+{b}",
            f"{a}+{b}",
            f"计算{a}与{b}之和",
        }
    if label.lower() in {"返回结果", "返回计算结果", "return result", "return the result"}:
        return bool(re.fullmatch(rf"return\s+{_RESULT}", code))
    if label.lower() in {"输出结果", "打印结果", "print result", "print the result", "output result"}:
        return bool(
            re.fullmatch(
                rf"(?:print\(\s*{_RESULT}\s*\)|(?:std::)?cout\s*<<\s*{_RESULT}(?:\s*<<\s*(?:std::)?endl)?)",
                code,
            )
        )
    if label.lower() in {"初始化计数器", "初始化计数器为0", "initialize counter", "initialize the counter"}:
        return bool(re.fullmatch(rf"(?:(?:int|long|unsigned)\s+)?{_COUNTER}\s*=\s*0", code))
    if label.lower() in {
        "计数器加一",
        "计数器加1",
        "计数器自增",
        "increment counter",
        "increment the counter",
    }:
        return bool(re.fullmatch(rf"(?:\+\+{_COUNTER}|{_COUNTER}\s*(?:\+\+|\+=\s*1))", code))
    return False
