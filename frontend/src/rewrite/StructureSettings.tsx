import { useEffect, useRef, useState } from 'react'
import { ChevronRight, GitBranch, X } from 'lucide-react'
import type { Options } from './client'
import { rules, selectedRules } from './rules'

type Props = {
  value: Options
  available: string[]
  language?: string
  disabled: boolean
  onChange: (options: Options) => void
}

function RulePicker({ value, available, language, onChange, close }: Props & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  const choices = rules.filter(rule => available.includes(rule.id))
  const deep = value.strength === 'deep'
  const selected = selectedRules(value, available)
  function toggle(id: string) {
    const ids = new Set(value.refactors === 'all' ? rules.map(rule => rule.id)
      : value.refactors === 'off' ? [] : value.refactors.split(','))
    if (ids.has(id)) ids.delete(id)
    else ids.add(id)
    onChange({ ...value, refactors: ids.size === rules.length ? 'all' : [...ids].join(',') || 'off' })
  }
  const python = language === 'Python'
  const examples: Record<string, string> = python ? {
    choice: 'return a if a > b else b',
    guards: 'if (x > 0) and (y > 0):',
    boolean: 'return bool(x > 0)',
  } : {}
  return <dialog ref={dialog} className="cs-dialog cs-rules" aria-labelledby="cs-rule-title" onClose={close}
    onClick={e => { if (e.target === e.currentTarget) close() }}>
    <div>
      <div className="cs-heading">
        <h2 id="cs-rule-title"><GitBranch />结构改写规则</h2>
        <button type="button" className="cs-icon" aria-label="关闭" onClick={close}><X /></button>
      </div>
      <p>{language ? language + ' 可用的规则' : '各语言按适用规则处理'}，已选 {selected.length} 项。未匹配的代码保留原结构。</p>
      <div className="cs-rule-list">
        {choices.map(rule => {
          const locked = rule.deep && !deep
          return <label key={rule.id} className={locked ? 'cs-inactive' : ''}>
            <input type="checkbox" aria-label={rule.title} disabled={locked}
              checked={selected.includes(rule)} onChange={() => toggle(rule.id)} />
            <span><b>{rule.title}</b>{rule.deep && <small>深度</small>}
              <span>{rule.detail}</span>
              <code>{examples[rule.id] ?? rule.example}</code>
            </span>
          </label>
        })}
      </div>
      <div className="cs-rule-actions">
        {!deep && choices.some(rule => rule.deep) && <button type="button" className="cs-text"
          onClick={() => onChange({ ...value, strength: 'deep' })}>切换到深度</button>}
        <button type="button" className="cs-primary" onClick={close}>完成</button>
      </div>
    </div>
  </dialog>
}

export default function StructureSettings(props: Props) {
  const { value, available, onChange, disabled } = props
  const [show, setShow] = useState(false)
  const active = selectedRules(value, available).length
  const inactive = !available.length || value.strength === 'light'
  return <>
    <div className={'cs-switches cs-structure' + (inactive ? ' cs-inactive' : '')}>
      <GitBranch />优化代码结构
      {inactive ? <small>{available.length ? '标准及以上' : '不适用'}</small>
        : <button className="cs-text" aria-label="选择结构规则" aria-haspopup="dialog" type="button"
          disabled={disabled} onClick={() => setShow(true)}>{active ? active + ' 项规则' : '选择规则'}<ChevronRight /></button>}
      <label>
        <input type="checkbox" role="switch" aria-label="优化代码结构" disabled={disabled || inactive}
          checked={active > 0} onChange={() => onChange({ ...value, refactors: active ? 'off' : 'all' })} />
        <span className="cs-track"><span /></span>
      </label>
    </div>
    {show && <RulePicker {...props} close={() => setShow(false)} />}
  </>
}
