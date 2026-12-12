import './portal-core/portal-core.js'
import {replay} from './rescue.js'
const {s,expired,receipt,outcome}=await replay(console.log)
console.log({contract:s.contract,block:s.block,secondsRemaining:s.expiry-s.now,finishAlone:'reverted',simulated:outcome,lateRescueRevertedAt:expired,actual:receipt})
