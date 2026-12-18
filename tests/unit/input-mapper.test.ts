import {describe,expect,it} from 'vitest';import {mapPoint} from '../../apps/web-client/src/services/input/input-mapper';
describe('mapPoint',()=>{it('maps a letterboxed viewport',()=>expect(mapPoint(250,200,{left:0,top:0,width:1000,height:600},1600,900)).toEqual({x:400,y:300}));});
