export function ConnectionStatus({connected,error}:{connected:boolean;error?:string}){return <p aria-live="polite">{connected?'Connected':'Disconnected'}{error?` — ${error}`:''}</p>}
