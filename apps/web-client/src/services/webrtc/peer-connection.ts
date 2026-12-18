import {localIceConfiguration} from './ice';
export function createPeerConnection(onTrack:(event:RTCTrackEvent)=>void,onIce:(candidate:RTCIceCandidate)=>void){const pc=new RTCPeerConnection(localIceConfiguration);pc.ontrack=onTrack;pc.onicecandidate=e=>{if(e.candidate)onIce(e.candidate)};return pc;}
