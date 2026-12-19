import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '../App'
import { rewriteTex } from './tex'
import { defaults } from './style'

let worker: { postMessage: ReturnType<typeof vi.fn>; terminate: ReturnType<typeof vi.fn>; onmessage?: (event: { data: unknown }) => void }

function register(instance: typeof worker) { worker = instance }

function mount(path = '/') {
  render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    extensions: ['.cpp', '.zip', '.tex'], max_bytes: 20971520, rewritable: ['.cpp', '.tex'],
    languages: [{ name: 'C++', extensions: ['.cpp'], example: 'int x;', naming: true, formatting: true }], filenames: {},
  })))
  vi.stubGlobal('Worker', class {
    postMessage = vi.fn()
    terminate = vi.fn()
    constructor() { register(this) }
  })
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  URL.createObjectURL = vi.fn(() => 'blob:lab')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('独立报告工作区接收报告，检查、取消单项改写、导出同格式文件，全程不上传', async () => {
  mount('/lab')
  const area = await screen.findByRole('button', { name: /点击选择/ })
  const text = '综上所述，我们测得电压为 4.98 V。\n我们记录了波形。'
  const bytes = new TextEncoder().encode(text)
  const file = new File([bytes], '电路实验.tex')
  fireEvent.drop(area, { dataTransfer: { files: [file] } })
  expect(screen.getByRole('link', { name: '工科报告' })).toHaveAttribute('aria-current', 'page')
  expect(screen.getByRole('radio', { name: '自动改写' })).toBeChecked()
  await userEvent.click(screen.getByRole('button', { name: '开始处理' }))
  expect(worker.postMessage).toHaveBeenCalledWith({ file, options: defaults, excluded: [] })
  act(() => worker.onmessage?.({ data: rewriteTex(bytes, defaults) }))
  const link = await screen.findByRole('link', { name: '下载报告' })
  expect(link).toHaveAttribute('download', '电路实验-改写.tex')
  await userEvent.click(screen.getByRole('button', { name: '查看改动' }))
  expect(screen.getByText('测得电压为 4.98 V。')).toBeVisible()
  await userEvent.click(screen.getAllByRole('checkbox')[0])
  await userEvent.click(screen.getByRole('button', { name: '关闭' }))
  expect(screen.queryByRole('link', { name: '下载报告' })).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: '查看改动' }))
  expect(screen.getAllByRole('checkbox')[0]).not.toBeChecked()
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '应用选择' }))
  expect(worker.postMessage).toHaveBeenCalledWith({ file, options: defaults, excluded: [0] })
  act(() => worker.onmessage?.({ data: rewriteTex(bytes, defaults, [0]) }))
  expect(await screen.findByText(/已改写 1 处/)).toBeVisible()
  await userEvent.click(screen.getByRole('radio', { name: '仅标记' }))
  await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:lab'))
  expect(screen.queryByRole('link', { name: '下载报告' })).toBeNull()
  expect(fetch).not.toHaveBeenCalled()
})

it('报告模式识别 PDF，与代码工作区独立，支持取消和错误重试', async () => {
  mount()
  await screen.findByLabelText('选择代码文件或 ZIP 压缩包')
  await userEvent.click(screen.getByRole('button', { name: '使用示例' }))
  await userEvent.click(screen.getByRole('link', { name: '工科报告' }))
  const input = await screen.findByLabelText('选择 TeX 源码或 PDF 报告')
  await userEvent.upload(input, new File(['%PDF-1.7\n'], '测量.PDF'))
  await userEvent.click(screen.getByRole('button', { name: '开始处理' }))
  await userEvent.click(screen.getByRole('button', { name: '取消' }))
  expect(worker.terminate).toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: '开始处理' }))
  act(() => worker.onmessage?.({ data: { error: '扫描件请先做 OCR' } }))
  expect(await screen.findByRole('alert')).toHaveTextContent('扫描件请先做 OCR')
  await userEvent.click(screen.getByRole('link', { name: '代码改写' }))
  expect(await screen.findByLabelText('选择代码文件或 ZIP 压缩包')).toBeInTheDocument()
  expect(screen.queryByText('测量.PDF')).toBeNull()
})
