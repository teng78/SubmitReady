import { strFromU8, unzipSync, zipSync } from 'fflate'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as lab from '../lab/client'
import { defaults } from '../lab/style'
import { runWriting, validateWriting, type Job } from './client'

const options: Job['options'] = { ...defaults, person: 'check', course: 'reading' }
const job = (file: File, excluded: number[] = []): Job => ({ file, options, excluded })
const signal = () => new AbortController().signal

function read(blob: Blob) {
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

afterEach(() => vi.restoreAllMocks())

describe('文科报告文件校验', () => {
  it.each([['DOCX', 20], ['pdf', 20], ['TeX', 2], ['latex', 2], ['XeLaTeX', 2], ['txt', 2]] as const)(
    '接受大小恰好为上限的 %s 文件，拒绝超限或空文件', (ext, mb) => {
      const file = (size: number) => ({ name: '作业.' + ext, size }) as File
      const limit = mb * 1024 * 1024
      expect(validateWriting(file(limit))).toBeUndefined()
      expect(validateWriting(file(limit + 1))).toContain(mb + ' MB')
      expect(validateWriting(file(0))).toContain('空')
    },
  )
  it('对旧版 Word 和双后缀文件给出格式提示，处理前再次校验', async () => {
    expect(validateWriting(new File(['x'], '心得.doc'))).toMatch(/docx.*pdf.*tex.*txt/i)
    await expect(runWriting(job(new File(['x'], '心得.txt.exe')), signal())).rejects.toThrow(/docx/i)
  })
})

it.each(['TeX', 'latex', 'xelatex', 'PDF'])('将 %s 的课程、选择和取消信号传给报告处理器', async ext => {
  const request = job(new File(['x'], '心得.' + ext), [1])
  const controller = new AbortController()
  const output = { blob: new Blob(), rows: [], warnings: [], excluded: [1], changed: 0 }
  const run = vi.spyOn(lab, 'runReport').mockResolvedValue(output)
  expect(await runWriting(request, controller.signal)).toBe(output)
  expect(run).toHaveBeenCalledWith(request, controller.signal)
})

it('以 UTF-8 导出文本，跳过取消勾选的行，不把待复核行计入已改写数', async () => {
  const input = '总而言之，我不同意。\r\n综上所述，父亲回过两次头。\r\n我受益匪浅。'
  const result = await runWriting(job(new File([input], '悦读课.TXT'), [0]), signal())
  expect(result.blob.type).toBe('text/plain;charset=utf-8')
  expect(strFromU8(await read(result.blob))).toBe(input.replace('综上所述，', ''))
  expect(result.excluded).toEqual([0])
  expect(result.changed).toBe(1)
  expect(result.rows).toHaveLength(3)
})

it('动态加载 Word 处理器，输出可解压的 DOCX 文件', async () => {
  const encode = (text: string) => new Uint8Array(new TextEncoder().encode(text).buffer)
  const type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  const doc = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:body><w:p><w:r><w:t>在阅读《背影》的过程中，我注意到父亲两次回头。</w:t></w:r></w:p></w:body></w:document>'
  const bytes = zipSync({
    '[Content_Types].xml': encode('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Override PartName="/word/document.xml" ContentType="' + type + '.main+xml"/></Types>'),
    '_rels/.rels': encode('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    'word/document.xml': encode(doc),
  })
  const result = await runWriting(job(new File([new Uint8Array(bytes)], '阅读笔记.DoCx')), signal())
  expect(result.blob.type).toBe(type)
  expect(result.changed).toBe(1)
  expect(strFromU8(unzipSync(await read(result.blob))['word/document.xml'])).toContain('读《背影》时，我注意到父亲两次回头。')
})

it('拒绝无效 UTF-8 文本和损坏的 DOCX', async () => {
  await expect(runWriting(job(new File([new Uint8Array([255])], '心得.txt')), signal())).rejects.toThrow()
  await expect(runWriting(job(new File(['损坏'], '心得.docx')), signal())).rejects.toThrow(/Word|docx/)
})

it('已取消的任务不启动 Worker，读取中的任务立即取消', async () => {
  const run = vi.spyOn(lab, 'runReport')
  const controller = new AbortController()
  const promise = runWriting(job(new File(['测试'], '阅读.txt')), controller.signal)
  controller.abort()
  await expect(promise).rejects.toBe(controller.signal.reason)
  await expect(runWriting(job(new File(['x'], '阅读.pdf')), controller.signal)).rejects.toBe(controller.signal.reason)
  expect(run).not.toHaveBeenCalled()
})
