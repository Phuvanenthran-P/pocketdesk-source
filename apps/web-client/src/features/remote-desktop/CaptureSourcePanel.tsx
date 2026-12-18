import { useState } from 'react'
import type { CaptureSource } from '../../types/laptopScreenMirrorHost'

export function CaptureSourcePanel() {
  const [sources, setSources] = useState<CaptureSource[]>([])
  const [selected, setSelected] = useState('')
  async function load() {
    const list = await window.laptopMirror?.capture.list()
    setSources(list ?? [])
  }
  async function select() {
    if (selected) await window.laptopMirror?.capture.select(selected)
  }
  return <section><h2>Windows capture</h2><button onClick={load}>List screens and windows</button><select value={selected} onChange={(event) => setSelected(event.target.value)}><option value="">Choose a source</option>{sources.map((source) => <option key={source.id} value={source.id}>{source.name}</option>)}</select><button disabled={!selected} onClick={select}>Use source</button></section>
}
