import './portal-core/portal-core.js'
import {replay} from './rescue.js'
const {s,early,expired,receipt,outcome}=await replay(console.log)
console.log({contract:s.contract,block:s.block,secondsRemaining:s.expiry-s.now,opened:[s.entries.A.opened,s.entries.B.opened],beforeBeaconRefusedAt:early,finishAlone:'reverted',onlyAThenFinish:'reverted',onlyBThenFinish:'reverted',bothThenFinish:outcome,lateBothAndRemainingARefusedAt:expired,actual:receipt})
