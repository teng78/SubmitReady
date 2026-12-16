export type Formats = { extensions: string[]; max_bytes: number; rewritable: string[]; max_source_bytes: number }
export type Options = {
  strength: 'light' | 'standard' | 'deep'
  naming: boolean
  comment_mode: 'keep' | 'shorten' | 'remove'
  formatting: boolean
}

export const defaults: Options = { strength: 'standard', naming: true, comment_mode: 'shorten', formatting: true }

export function sizeLabel(bytes: number) {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1048576) return +(bytes / 1024).toFixed(1) + ' KB'
  return +(bytes / 1048576).toFixed(1) + ' MB'
}

export const samples = {
  'C++': {
    name: 'example.cpp',
    code: '#include <iostream>\n\nint add(int a,int b) {\n    // 步骤 1：计算两数之和\n    int final_result=a+b;\n    return final_result;\n}\n\nint main() {\n    std::cout<<add(3, 4)<<std::endl;\n    return 0;\n}\n',
  },
  Python: {
    name: 'example.py',
    code: 'def add(a,b):\n    # 步骤 1：计算两数之和\n    final_result=a+b\n    return final_result\n\n\nprint(add(3,4))\n',
  },
  Verilog: {
    name: 'example.v',
    code: 'module adder(input [7:0] a,b,output [8:0] y);\n  // 步骤 1：保留进位\n  assign y=a+b;\nendmodule\n',
  },
}

export function exampleFile(sample: typeof samples[keyof typeof samples]) {
  return new File([sample.code], sample.name, { type: 'text/plain' })
}

export function selectionError(files: File[], formats: Formats) {
  if (files.length !== 1) return '每次可上传一个文件。多个文件请先打包成 ZIP。'
  const [file] = files
  if (!formats.extensions.some((ext) => file.name.toLowerCase().endsWith(ext))) {
    return '不支持这个文件类型，请选择代码文件或 ZIP 压缩包。'
  }
  if (file.size === 0) return '文件为空，请重新选择。'
  if (file.size > formats.max_bytes) return '文件过大，请上传不超过 ' + sizeLabel(formats.max_bytes) + ' 的文件。'
}

export async function getFormats(signal: AbortSignal): Promise<Formats> {
  const response = await fetch('/api/rewrite/formats', { signal })
  if (!response.ok) throw new Error()
  const result = await response.json() as Formats
  if (!result.extensions?.length || !result.max_bytes) throw new Error()
  return result
}

export async function submitFile(file: File, options: Options, signal: AbortSignal) {
  const body = new FormData()
  body.set('file', file)
  for (const [key, value] of Object.entries(options)) body.set(key, String(value))
  const response = await fetch('/api/rewrite', { method: 'POST', body, signal })
  if (!response.ok) {
    const detail = await response.json().catch(() => null)
    throw new Error(detail?.error?.message || (response.status === 413 ? '文件太大，请缩小后重试。' : '处理失败，请稍后重试。'))
  }
  function metric(key: string) {
    const raw = response.headers.get(key)
    if (!raw || !/^\d+$/.test(raw)) throw new Error('服务器返回了无效的处理结果，请刷新后重试。')
    return Number(raw)
  }
  const count = metric('X-Code-Files')
  const changed = metric('X-Changed-Files')
  const skipped = metric('X-Skipped-Files')
  if (response.headers.get('X-Rewrite-Mode') !== 'rules' || count < 1 || changed + skipped > count) {
    throw new Error('服务器返回了无效的文件，请稍后重试。')
  }
  const blob = await response.blob()
  if (blob.size !== metric('X-Output-Size')) throw new Error('文件传输不完整，请重试。')
  return {
    count, changed, skipped, blob,
    reason: response.headers.get('X-Rewrite-Reason') || '',
    encoding: response.headers.get('X-Source-Encoding') || 'utf-8',
    removedLines: response.headers.get('X-Removed-Lines')?.split(',').map(Number) ?? [],
    renamed: Number(response.headers.get('X-Renamed-Symbols')),
    comments: Number(response.headers.get('X-Edited-Comments')),
    spacing: Number(response.headers.get('X-Spacing-Edits')),
  }
}

export type Result = Awaited<ReturnType<typeof submitFile>> & { url: string }
