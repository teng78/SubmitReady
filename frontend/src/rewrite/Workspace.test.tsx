import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'

const formats = { extensions: ['.v', '.zip', '.py', '.cpp'], max_bytes: 20971520 }

function mount(post: (init: RequestInit) => Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn((path: string, init: RequestInit) =>
    path === '/api/rewrite/formats' ? Promise.resolve(Response.json(formats)) : post(init)))
  render(<MemoryRouter><App /></MemoryRouter>)
  return screen.findByLabelText('选择代码文件或 ZIP 压缩包')
}

function success(request: RequestInit) {
  const file = (request.body as FormData).get('file') as File
  return new Response(new Uint8Array(file.size), {
    headers: { 'X-Code-Files': '1', 'X-Rewrite-Mode': 'preview', 'Content-Type': 'application/octet-stream' },
  })
}

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:test')
  URL.revokeObjectURL = vi.fn()
})

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('代码改写预览', () => {
  it('提交选择的参数并提供同名下载，替换时释放原文件', async () => {
    const post = vi.fn<(request: RequestInit) => Promise<Response>>(async request => success(request))
    const input = await mount(post)
    expect(screen.getByText(/暂不修改代码/)).toBeVisible()
    const file = new File(['module top; endmodule'], '顶层.v')
    await userEvent.upload(input, file)
    expect(post).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('radio', { name: '深度' }))
    await userEvent.click(screen.getByRole('switch', { name: '优化变量命名' }))
    await userEvent.click(screen.getByRole('button', { name: '开始处理' }))
    const link = await screen.findByRole('link', { name: '下载文件' })
    expect(link).toHaveAttribute('download', file.name)
    expect(link).toHaveAttribute('href', 'blob:test')
    const data = post.mock.calls[0][0].body as FormData
    expect(data.get('file')).toBe(file)
    expect(data.get('strength')).toBe('deep')
    expect(data.get('naming')).toBe('false')
    await userEvent.click(screen.getByRole('button', { name: '移除文件' }))
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test')
    expect(screen.queryByRole('link', { name: '下载文件' })).not.toBeInTheDocument()
  })

  it('拖入多个文件、错误类型和超限文件时不提交', async () => {
    const post = vi.fn()
    await mount(post)
    const area = screen.getByRole('button', { name: /点击上传/ })
    for (const files of [[new File(['x'], 'test.pdf')], [new File(['a'], 'a.py'), new File(['b'], 'b.cpp')], [new File([new Uint8Array(20971521)], 'big.zip')]]) {
      fireEvent.drop(area, { dataTransfer: { files } })
      expect(screen.getByRole('alert')).toBeVisible()
    }
    expect(post).not.toHaveBeenCalled()
  })

  it('使用示例并在校验失败后允许重试', async () => {
    const post = vi.fn().mockResolvedValueOnce(Response.json({ error: { message: '文件读取失败' } }, { status: 400 }))
      .mockImplementationOnce(async (request: RequestInit) => success(request))
    await mount(post)
    await userEvent.click(screen.getByRole('button', { name: '使用示例' }))
    expect(screen.getByText('example.cpp')).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: '开始处理' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('文件读取失败')
    await userEvent.click(screen.getByRole('button', { name: '开始处理' }))
    expect(await screen.findByRole('link', { name: '下载文件' })).toHaveAttribute('download', 'example.cpp')
    await userEvent.click(screen.getByRole('radio', { name: '轻度' }))
    await waitFor(() => expect(screen.queryByRole('link', { name: '下载文件' })).toBeNull())
    await userEvent.click(screen.getByRole('button', { name: '重置' }))
    expect(screen.getByRole('radio', { name: '标准' })).toBeChecked()
  })

  it('拒绝不完整的下载，避免将错误响应保存为代码', async () => {
    await mount(async () => new Response('x', {
      headers: { 'X-Code-Files': '1', 'X-Rewrite-Mode': 'preview' },
    }))
    await userEvent.click(screen.getByRole('button', { name: '使用示例' }))
    await userEvent.click(screen.getByRole('button', { name: '开始处理' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('文件传输不完整')
    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })

  it('处理期间阻止重复提交并允许取消', async () => {
    const post = vi.fn(() => new Promise<Response>(() => {}))
    await mount(post)
    await userEvent.click(screen.getByRole('button', { name: '使用示例' }))
    await userEvent.click(screen.getByRole('button', { name: '开始处理' }))
    expect(screen.getByRole('button', { name: '处理中' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(screen.getByRole('button', { name: '开始处理' })).toBeEnabled()
    expect(post).toHaveBeenCalledTimes(1)
  })
})
