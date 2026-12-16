"""Preview transport. No code execution, extraction to disk or source edits."""

from __future__ import annotations

import io
import zipfile
import zlib
from dataclasses import dataclass
from pathlib import PurePosixPath
from typing import BinaryIO

from app.services.extractor import ExtractionError, SafeExtractor

SUPPORTED_FORMATS = (
    ".cpp .cc .cxx .hpp .hxx .c .h .v .vh .sv .svh .vhd .vhdl .py .pyw .java "
    ".js .jsx .mjs .ts .tsx .vue .html .css .go .rs .cs .kt .kts .swift .rb "
    ".php .lua .m .r .scala .sh .sql .dart .s .asm .zip"
).split()


class RewriteError(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code


@dataclass(frozen=True)
class Preview:
    name: str
    data: bytes
    archive: bool
    code_files: int


def _looks_like_source(sample: bytes) -> bool:
    return bool(sample.strip()) and (b"\x00" not in sample or sample.startswith((b"\xff\xfe", b"\xfe\xff")))


def _count_sources(data: bytes, extractor: SafeExtractor) -> int:
    count = 0
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            for entry, path, is_dir in extractor.validate_entries(archive):
                if is_dir:
                    continue
                if entry.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
                    raise RewriteError(400, "ZIP_METHOD", "请用标准 ZIP（存储或 Deflate）重新压缩。")
                with archive.open(entry) as stream:
                    sample = stream.read(8192)
                    if (
                        path.suffix.lower() in SUPPORTED_FORMATS
                        and path.suffix.lower() != ".zip"
                        and _looks_like_source(sample)
                    ):
                        count += 1
                    # Read through EOF for CRC verification without accumulating expanded files.
                    while stream.read(64 * 1024):
                        pass
    except ExtractionError as exc:
        if exc.code in {"TOO_MANY_FILES", "EXTRACTED_TOO_LARGE"}:
            raise RewriteError(413, exc.code, "ZIP 内文件过多或解压后体积过大，请拆分后上传。") from exc
        raise RewriteError(400, exc.code, "ZIP 含不安全路径、重复文件、加密文件或链接，请重新打包。") from exc
    except (zipfile.BadZipFile, EOFError, OSError, ValueError, RuntimeError, zlib.error) as exc:
        raise RewriteError(400, "INVALID_ZIP", "无法读取 ZIP，请检查压缩包是否完整。") from exc
    if count == 0:
        raise RewriteError(422, "NO_SOURCE", "ZIP 中未找到可用的代码文件，请检查文件类型和内容。")
    return count


def preview_upload(filename: str | None, stream: BinaryIO, extractor: SafeExtractor) -> Preview:
    name = PurePosixPath((filename or "").replace("\\", "/")).name
    suffix = PurePosixPath(name).suffix.lower()
    if suffix not in SUPPORTED_FORMATS or any(ord(char) < 32 for char in name):
        raise RewriteError(422, "UNSUPPORTED_FILE", "请选择支持的源代码文件或 ZIP 压缩包。")
    data = stream.read(extractor.max_zip_bytes + 1)
    if len(data) > extractor.max_zip_bytes:
        raise RewriteError(413, "UPLOAD_TOO_LARGE", "上传文件超过大小限制，请缩小文件后重试。")
    if suffix == ".zip":
        return Preview(name, data, True, _count_sources(data, extractor))
    if not _looks_like_source(data[:8192]):
        raise RewriteError(422, "INVALID_SOURCE", "文件为空或包含二进制内容，请选择文本代码文件。")
    return Preview(name, data, False, 1)
