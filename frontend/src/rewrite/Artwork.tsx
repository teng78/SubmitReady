const waves = Array.from({ length: 28 }, (_, i) =>
  'M-10 ' + (192 + i * 6) + ' C265 ' + (210 - i * 7) + ' 290 ' + (583 + i * 3)
  + ' 707 483 S1134 ' + (98 - i * 5) + ' 1450 ' + (126 + i * 8))

export function Waves() {
  return <svg className="cs-waves" viewBox="0 0 1440 650" preserveAspectRatio="none" fill="none" aria-hidden="true">
    {waves.map((path) => <path key={path} d={path} stroke="currentColor" strokeWidth=".9" />)}
  </svg>
}

export function LanguageMarks() {
  return <div className="cs-languages" aria-label="常用文件类型">
    <span><svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 1 22 6.6v10.8L12 23 2 17.4V6.6z" fill="#548fd4" />
      <path d="m2 17.4 20-10.8v10.8L12 23Z" fill="#1263af" />
      <path d="M13.7 8a5 5 0 1 0 0 8" stroke="white" fill="none" strokeWidth="2.5" />
      <path d="M13 12h8m-6-2v4m4-4v4" stroke="white" strokeWidth="1.2" />
    </svg>C++</span>
    <span><svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#3479ae" d="M12 1q-6 0-6 3v3h6v1H4q-3 0-3 5t3.5 5H6v-3q0-4 4-4h5q3 0 3-3V4q0-3-6-3Z" />
      <path fill="#ffbf32" d="M12 23q6 0 6-3v-3h-6v-1h8q3 0 3-5t-3.5-5H19v3q0 3-4 3h-5q-3 0-3 3v5q0 3 5 3Z" />
      <circle cx="9" cy="4" r="1" fill="white"/><circle cx="15" cy="20" r="1" fill="white"/>
    </svg>Python</span>
    <span><svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="4" fill="#8460dc"/>
      <path d="M7.6 7.8 12 17l4.4-9.2" fill="none" strokeWidth="2.5" stroke="white" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>Verilog</span>
    <span><svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M16 1c1 4-10 5-4 11M19 5c-7 3-5 5-4 6" stroke="#ed6b41" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <path d="M5 13q6 2 13 0M6 16q6 2 10 0M8 19q3 1 7 0M5 20q-6 3 13 2M19 12q5 0 0 4" stroke="#427ab7" strokeWidth="1.5" fill="none" strokeLinecap="round" />
    </svg>Java</span>
    <span><svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="3" fill="#f9d33d" />
      <text x="6" y="19" fontWeight="bold" fill="#413612" fontSize="12" fontFamily="Arial">JS</text>
    </svg>JavaScript</span>
  </div>
}
