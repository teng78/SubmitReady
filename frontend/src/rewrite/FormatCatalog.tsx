import { useState } from 'react'
import { Search } from 'lucide-react'
import { capabilities, sizeLabel, type Formats, type SourceLanguage } from './client'

type Props = { formats: Formats; onSample?: (item: SourceLanguage) => void }

export default function FormatCatalog({ formats, onSample }: Props) {
  const [query, setQuery] = useState('')
  const search = query.trim().toLowerCase()
  const extraNames = Object.entries(formats.filenames)
  const aliases = (item: SourceLanguage) => extraNames.filter(([, ext]) => item.extensions.includes(ext)).map(([name]) => name)
  const items = formats.languages.filter(item => {
    const names = [item.name, ...item.extensions, ...aliases(item)]
    if (item.name === 'Verilog') names.push('SystemVerilog')
    return names.some(name => name.toLowerCase().includes(search))
  })
  if (search) {
    const exact = (item: SourceLanguage) => item.name.toLowerCase() === search || item.extensions.includes(search)
    items.sort((a, b) => Number(exact(b)) - Number(exact(a)))
  }
  const originals = formats.extensions.filter(ext => ext !== '.zip' && !formats.rewritable.includes(ext))
  const matchesOriginal = originals.some(ext => ext.includes(search))
  const zip = '.zip'.includes(search)
  return <>
    <label className="cs-search">
      <Search size={18} />
      <input type="search" aria-label="搜索语言或扩展名" placeholder="搜索语言或扩展名，如 Java、.tsx" value={query}
        onChange={event => setQuery(event.target.value)} />
    </label>
    <div className="cs-match" role="status">
      {items.length ? (search ? '匹配 ' + items.length + ' 组' : formats.rewritable.length + ' 种源码扩展名')
        : matchesOriginal || zip ? '其他格式' : '没有匹配的格式，试试文件后缀'}
      <span>单份源码上限 {sizeLabel(formats.max_source_bytes)}</span>
    </div>
    <div className="cs-language-list" key={search} tabIndex={0}>
      {items.map(item => <div className="cs-language" key={item.name}>
        <div>
          <strong>{item.name}</strong>
          <div className="cs-exts">{[...item.extensions, ...aliases(item)].map(name => <code key={name}>{name}</code>)}</div>
        </div>
        <span>{capabilities(item)}</span>
        {onSample && <button type="button" className="cs-text" aria-label={'试用 ' + item.name + ' 示例'}
          onClick={() => onSample(item)}>试用</button>}
      </div>)}
      {matchesOriginal && <p>{originals.join('、')} 仅保留原件。</p>}
      {zip && <p>ZIP 可混合多种源码，保留目录、附件和文件名。</p>}
    </div>
    <p>上传上限 {sizeLabel(formats.max_bytes)}。每个 ZIP 最多处理 200 份源码，合计 4 MB。其余文件原样保留。</p>
  </>
}
