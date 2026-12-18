import { useState } from 'react'

export function useAndroidDevice() {
  const [status, setStatus] = useState('Not checked')

  async function refresh() {
    try {
      const result = await window.laptopMirror?.android.status()
      setStatus(result?.available ? `${result.devices.length} device(s) detected` : 'ADB unavailable')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Unable to check Android devices')
    }
  }

  return { status, refresh }
}
