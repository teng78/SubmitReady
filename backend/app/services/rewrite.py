"""Validate uploads, apply local rules and preserve untouched archive members."""

from __future__ import annotations

import copy
import io
import shutil
import zipfile
import zlib
from collections import Counter
from dataclasses import dataclass, field
from pathlib import PurePosixPath
from typing import BinaryIO

from app.services.extractor import ExtractionError, SafeExtractor
from app.services.source_languages import EXTENSIONS, SPECIAL_NAMES, SUPPORTED_FORMATS
from app.services.source_style import MAX_SOURCE_BYTES, Options, Styled, style_source


def _suffix(path: PurePosixPath) -> str:
    return SPECIAL_NAMES.get(path.name.lower(), path.suffix.lower())


class RewriteError(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code


@dataclass
class Report:
    name: str
    data: bytes
    archive: bool
    code_files: int = 0
    changed: int = 0
    skipped: int = 0
    renamed: int = 0
    comments: int = 0
    spacing: int = 0
    reason: str = ""
    encoding: str = ""
    removed_lines: tuple[int, ...] = ()
    refactor_counts: Counter[str] = field(default_factory=Counter)
    refactor_lines: tuple[tuple[int, str], ...] = ()

    def record(self, styled: Styled, changed: bool) -> None:
        self.code_files += 1
        self.changed += int(changed)
        self.skipped += int(bool(styled.reason))
        self.renamed += styled.renamed
        self.comments += styled.comments
        self.spacing += styled.spacing
        self.refactor_counts.update(rule for _, rule in styled.refactors)
        if not self.archive:
            self.refactor_lines = styled.refactors
            self.reason = styled.reason
            self.encoding = styled.encoding
            self.removed_lines = styled.removed_lines


def _looks_like_source(sample: bytes) -> bool:
    return bool(sample.strip()) and (b"\x00" not in sample or sample.startswith((b"\xff\xfe", b"\xfe\xff")))


def _archive(report: Report, extractor: SafeExtractor, options: Options) -> None:
    # Retain only edited sources in the first pass. Stream everything else directly
    # into the output when needed, without creating a project workspace.
    changed: dict[str, bytes] = {}
    budget = 4 * 1024 * 1024
    remaining = 200
    try:
        with zipfile.ZipFile(io.BytesIO(report.data)) as archive:
            entries = extractor.validate_entries(archive)
            for entry, path, is_dir in entries:
                if entry.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
                    raise RewriteError(400, "ZIP_METHOD", "请用标准 ZIP（存储或 Deflate）重新压缩。")
                if is_dir and entry.file_size:
                    raise RewriteError(400, "INVALID_ZIP", "ZIP 目录条目无效。")
                suffix = _suffix(path)
                with archive.open(entry) as stream:
                    sample = stream.read(8192)
                    if (
                        not is_dir
                        and suffix in SUPPORTED_FORMATS
                        and suffix != ".zip"
                        and _looks_like_source(sample)
                    ):
                        if suffix not in EXTENSIONS:
                            report.record(Styled(b"", "unsupported"), False)
                        elif entry.file_size > min(budget, MAX_SOURCE_BYTES) or not remaining:
                            report.record(Styled(b"", "limit"), False)
                        else:
                            payload = sample + stream.read()
                            budget -= len(payload)
                            remaining -= 1
                            result = style_source(payload, suffix, options)
                            report.record(result, result.data != payload)
                            if result.data != payload:
                                changed[entry.filename] = result.data
                    # Validate CRC even for files that do not participate in rewriting.
                    while stream.read(64 * 1024):
                        pass
            if not report.code_files:
                raise RewriteError(422, "NO_SOURCE", "ZIP 中未找到可用的代码文件，请检查文件类型和内容。")
            if not changed:
                return
            output = io.BytesIO()
            with zipfile.ZipFile(output, "w") as target:
                target.comment = archive.comment
                for entry, _, _ in entries:
                    # zipfile mutates the output ZipInfo. Do not share it with the reader.
                    with target.open(copy.copy(entry), "w") as writer:
                        if entry.filename in changed:
                            writer.write(changed[entry.filename])
                        else:
                            with archive.open(entry) as reader:
                                shutil.copyfileobj(reader, writer, 64 * 1024)
            report.data = output.getvalue()
    except ExtractionError as exc:
        if exc.code in {"TOO_MANY_FILES", "EXTRACTED_TOO_LARGE"}:
            raise RewriteError(413, exc.code, "ZIP 内文件过多或解压后体积过大，请拆分后上传。") from exc
        raise RewriteError(400, exc.code, "ZIP 含不安全路径、重复文件、加密文件或链接，请重新打包。") from exc
    except (zipfile.BadZipFile, EOFError, OSError, ValueError, RuntimeError, zlib.error) as exc:
        raise RewriteError(400, "INVALID_ZIP", "无法读取 ZIP，请检查压缩包是否完整。") from exc


def rewrite_upload(
    filename: str | None, stream: BinaryIO, extractor: SafeExtractor, options: Options
) -> Report:
    name = PurePosixPath((filename or "").replace("\\", "/")).name
    suffix = _suffix(PurePosixPath(name))
    if suffix not in SUPPORTED_FORMATS or any(ord(char) < 32 for char in name):
        raise RewriteError(422, "UNSUPPORTED_FILE", "请选择支持的源代码文件或 ZIP 压缩包。")
    data = stream.read(extractor.max_zip_bytes + 1)
    if len(data) > extractor.max_zip_bytes:
        raise RewriteError(413, "UPLOAD_TOO_LARGE", "上传文件超过大小限制，请缩小文件后重试。")
    report = Report(name, data, suffix == ".zip")
    if report.archive:
        _archive(report, extractor, options)
    else:
        if not _looks_like_source(data[:8192]):
            raise RewriteError(422, "INVALID_SOURCE", "文件为空或包含二进制内容，请选择文本代码文件。")
        result = style_source(data, suffix, options)
        report.record(result, result.data != data)
        report.data = result.data
    return report
