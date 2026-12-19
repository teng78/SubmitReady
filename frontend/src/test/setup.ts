import '@testing-library/jest-dom/vitest'
import { configure } from '@testing-library/react'

// The first route includes deferred imports; allow cold transforms on slower hosts.
configure({ asyncUtilTimeout: 4000 })

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock as unknown as typeof ResizeObserver
