import { AlignLeft, CaseSensitive, MessageSquareText, RotateCcw, SlidersHorizontal } from 'lucide-react'
import StructureSettings from './StructureSettings'
import { defaults, type Options } from './client'

const levels = [
  ['light', '轻度'],
  ['standard', '标准'],
  ['deep', '深度'],
] as const

const switches = [
  ['naming', '优化变量命名', CaseSensitive],
  ['formatting', '整理代码排版', AlignLeft],
] as const

type Props = { available: string[]; language?: string; naming: boolean; formatting: boolean; value: Options; disabled: boolean; onChange: (value: Options) => void }

export default function Settings({ value, disabled, onChange, naming, formatting, available, language }: Props) {
  return <>
    <div className="cs-heading">
      <h2><SlidersHorizontal />改写设置</h2>
      <button type="button" className="cs-text" disabled={disabled} onClick={() => onChange(defaults)}>
        <RotateCcw />重置
      </button>
    </div>
    <fieldset className="cs-level" disabled={disabled || !formatting}>
      <legend>改写强度</legend>
      <div>
        {levels.map(([key, label], index) => <label key={key}>
          <input type="radio" name="strength" value={key} checked={value.strength === key}
            onChange={() => onChange({ ...value, strength: key })} />
          <span>
            <svg width="17" height="16" viewBox="0 0 17 16" aria-hidden="true">
              {[0, 1, 2].map(i => <rect key={i} x={1 + i * 5.5} y={9 - 3.5 * i} width="3.3" height={6 + 3.5 * i}
                rx="1.3" fill="currentColor" opacity={i > index ? '.25' : '1'} />)}
            </svg>{label}
          </span>
        </label>)}
      </div>
    </fieldset>
    <StructureSettings value={value} onChange={onChange} disabled={disabled} available={available} language={language} />
    <div className="cs-switches">
      {switches.map(([key, label, Icon]) => {
        const supported = key === 'naming' ? naming : formatting
        const inactive = !supported || (key === 'naming' && value.strength === 'light')
        return <label key={key} className={inactive ? 'cs-inactive' : ''}>
          <Icon />{label}{inactive && <small>{supported ? '标准及以上' : '不适用'}</small>}
          <input type="checkbox" role="switch" aria-label={label} disabled={disabled || inactive}
            checked={value[key] && !inactive} onChange={() => onChange({ ...value, [key]: !value[key] })} />
          <span className="cs-track"><span /></span>
        </label>
      })}
      <label>
        <MessageSquareText />代码注释
        <select aria-label="代码注释" disabled={disabled} value={value.comment_mode}
          onChange={event => onChange({ ...value, comment_mode: event.target.value as Options['comment_mode'] })}>
          <option value="keep">保留原文</option>
          <option value="shorten">精简注释</option>
          <option value="remove">删除普通注释</option>
        </select>
      </label>
    </div>
  </>
}
