import { strFromU8, unzipSync, zipSync } from 'fflate'
import { expect, it } from 'vitest'
import { defaults, type Options } from '../lab/style'
import { rewriteDocx } from './docx'

const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'
const titleStyle = '<w:style w:type="paragraph" w:styleId="14"><w:name w:val="heading 1"/></w:style>'
const para = '<w:p><w:r><w:t>综上所述，我们测得电压。</w:t></w:r></w:p>'
const reading: Options = { ...defaults, course: 'reading', person: 'check' }
const strToU8 = (value: string) => new Uint8Array(new TextEncoder().encode(value).buffer)

function fixture(body: string, extra: Record<string, Uint8Array> = {}) {
  const text = '<w:document xmlns:w="' + word + '"><w:body>' + body + '</w:body></w:document>'
  return zipSync({
    '[Content_Types].xml': strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="' + type + '"/></Types>'),
    '_rels/.rels': strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    'word/document.xml': strToU8(text),
    'word/styles.xml': strToU8('<w:styles xmlns:w="' + word + '">' + titleStyle + '</w:styles>'),
    'word/media/book.png': new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    'word/footnotes.xml': strToU8('<w:footnotes xmlns:w="' + word + '"><w:footnote w:id="1">' + para + '</w:footnote></w:footnotes>'),
    ...extra,
  })
}

function readDocument(bytes: Uint8Array) {
  return new DOMParser().parseFromString(strFromU8(unzipSync(bytes)['word/document.xml']), 'application/xml')
}

it('Word 校对保留有冲突的原句，确认建议后写回并重判', () => {
  const first = '访谈了20位同学，其中14人支持调整排班，6人反对。'
  const last = '总而言之，大家一致认为应该调整排班。'
  const input = fixture([first, last].map(line => '<w:p><w:r><w:t>' + line + '</w:t></w:r></w:p>').join(''))
  const options: Options = { ...reading, course: 'practice' }
  const out = rewriteDocx(input, options)
  expect(out.bytes).toBe(input)
  expect(out.rows[0].insight?.where).toBe('第 1 段')
  const suggestion = out.rows[0].insight?.suggestion
  expect(suggestion).toContain('14 人支持调整排班')
  const edited = rewriteDocx(input, { ...options, edits: { 0: suggestion! } })
  expect(readDocument(edited.bytes).documentElement.textContent).toBe(first + suggestion)
  expect(edited.rows[0].notes).toHaveLength(0)
})

it('跨文本节点识别套话，保留下划线、加粗、书名、表格和其他文档部件', () => {
  const heading = '<w:p><w:pPr><w:pStyle w:val="14"/></w:pPr><w:r><w:t>综上所述，标题</w:t></w:r></w:p>'
  const body = '<w:p><w:r><w:t>综上</w:t></w:r><w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>所述，我喜欢</w:t></w:r>' +
    '<w:r><w:rPr><w:b/></w:rPr><w:t>《茶馆》</w:t></w:r><w:r><w:t>。值得注意的是，结局留有余地。</w:t></w:r></w:p>'
  const input = fixture(heading + body + '<w:tbl><w:tr><w:tc>' + para + '</w:tc></w:tr></w:tbl>')
  const output = rewriteDocx(input, defaults)
  expect(output.rows).toHaveLength(1)
  expect(output.rows[0]).toMatchObject({ after: '我喜欢《茶馆》。结局留有余地。', where: '第 2 段' })
  const doc = readDocument(output.bytes)
  const texts = Array.from(doc.getElementsByTagNameNS(word, 't'), t => t.textContent)
  expect(texts).toEqual(['综上所述，标题', '', '我喜欢', '《茶馆》', '。结局留有余地。', '综上所述，我们测得电压。'])
  expect(doc.getElementsByTagNameNS(word, 'u')).toHaveLength(1)
  expect(doc.getElementsByTagNameNS(word, 'b')).toHaveLength(1)
  const before = unzipSync(input), after = unzipSync(output.bytes)
  for (const key of Object.keys(before)) if (key !== 'word/document.xml') expect(after[key]).toEqual(before[key])
  expect(rewriteDocx(input, defaults, [0]).bytes).toBe(input)
})

it('保留链接、脚注、图片、跨段域和修订记录，分别选择正文改动', () => {
  const link = '<w:hyperlink w:anchor="note"><w:r><w:t>我们测得结果。</w:t></w:r></w:hyperlink>'
  const ref = '<w:r><w:footnoteReference w:id="1"/></w:r><w:r><w:drawing/></w:r>'
  const field = '<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r></w:p>' + para +
    '<w:p><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>'
  const revision = '<w:p><w:ins><w:r><w:t>综上所述，修订版。</w:t></w:r></w:ins></w:p>'
  const input = fixture(para.replace('</w:p>', link + ref + '</w:p>') + field + revision + para)
  const result = rewriteDocx(input, defaults, [1])
  expect(result.rows.map(row => row.where)).toEqual(['第 1 段', '第 6 段'])
  const doc = readDocument(result.bytes)
  expect(doc.getElementsByTagNameNS(word, 'hyperlink')[0].textContent).toBe('我们测得结果。')
  expect(doc.getElementsByTagNameNS(word, 'drawing')).toHaveLength(1)
  expect(doc.getElementsByTagNameNS(word, 'footnoteReference')[0].getAttributeNS(word, 'id')).toBe('1')
  const text = Array.from(doc.getElementsByTagNameNS(word, 'p'), p => p.textContent)
  expect(text).toEqual(['测得电压。我们测得结果。', '', '综上所述，我们测得电压。', '', '综上所述，修订版。', '综上所述，我们测得电压。'])
})

it('按悦读课句式修改正文，保留加粗书名和参考文献章节', () => {
  const sentence = '<w:p><w:r><w:t>在阅读</w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>《背影》</w:t></w:r>' +
    '<w:r><w:t>的过程中，我注意到父亲两次回头。</w:t></w:r></w:p>'
  const refs = '<w:p><w:pPr><w:pStyle w:val="14"/></w:pPr><w:r><w:t>参考</w:t><w:t>文献</w:t></w:r></w:p>'
  const result = rewriteDocx(fixture(sentence + refs + sentence), reading)
  expect(result.rows).toHaveLength(1)
  const doc = readDocument(result.bytes)
  expect(Array.from(doc.getElementsByTagNameNS(word, 't'), t => t.textContent)).toEqual([
    '读', '《背影》', '时，我注意到父亲两次回头。', '参考', '文献',
    '在阅读', '《背影》', '的过程中，我注意到父亲两次回头。',
  ])
})

it('按最终确认的文稿写回首尾空格、特殊字符和增补文字，并尊重取消选中', () => {
  const input = fixture('<w:p><w:r><w:t>我受益匪浅。</w:t></w:r></w:p>')
  const options = { ...reading, edits: { 0: ' 书页 <7> & 折痕。 ' } }
  const result = rewriteDocx(input, options)
  const text = readDocument(result.bytes).getElementsByTagNameNS(word, 't')[0]
  expect(text.textContent).toBe(options.edits[0])
  expect(text.getAttribute('xml:space')).toBe('preserve')
  expect(rewriteDocx(input, options, [0]).bytes).toBe(input)
  expect(() => rewriteDocx(input, { ...reading, edits: { 0: '含有\t制表符' } })).toThrow(/制表符/)
})

it('不改动无需润色的文档，拒绝非 Word 文件、损坏归档、宏、签名和危险路径', () => {
  const clean = fixture('<w:p><w:r><w:t>书页有一道折痕。</w:t></w:r></w:p>')
  expect(rewriteDocx(clean, defaults).bytes).toBe(clean)
  const bad = new Uint8Array(fixture(para))
  bad[bad.length - 28] ^= 1
  for (const input of [new Uint8Array([1, 2]), bad, zipSync({ 'word/document.xml': strToU8(para) }),
    fixture(para, { 'word/document.xml': strToU8('<broken>') }),
    fixture(para, { '../x': strToU8('x') }), fixture(para, { '_xmlsignatures/sig1.xml': strToU8('sig') }),
    fixture(para, { 'word/vbaProject.bin': strToU8('macro') })]) {
    expect(() => rewriteDocx(input, defaults)).toThrow()
  }
})

it('验证正文以外部件的完整性，拒绝异常大小、带实体的 XML 和限制编辑的文档', () => {
  const badCrc = fixture(para)
  const view = new DataView(badCrc.buffer)
  const directory = view.getUint32(badCrc.length - 6, true)
  // Give both ZIP records the same incorrect checksum.
  badCrc[14] ^= 1
  badCrc[directory + 16] ^= 1
  expect(() => rewriteDocx(badCrc, reading)).toThrow(/完整/)
  const large = fixture(para, { 'word/settings.xml': new Uint8Array(4 * 1024 * 1024 + 1) })
  expect(() => rewriteDocx(large, reading)).toThrow(/过大/)
  const entity = '<!DOCTYPE x [<!ENTITY x "1">]><w:styles xmlns:w="' + word + '">&x;</w:styles>'
  expect(() => rewriteDocx(fixture(para, { 'word/styles.xml': strToU8(entity) }), reading)).toThrow(/完整/)
  const lock = '<w:settings xmlns:w="' + word + '"><w:documentProtection w:enforcement="1"/></w:settings>'
  expect(() => rewriteDocx(fixture(para, { 'word/settings.xml': strToU8(lock) }), reading)).toThrow(/限制编辑/)
})
