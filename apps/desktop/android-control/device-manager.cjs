'use strict';
const {getStatus}=require('./adb-manager.cjs');
class DeviceManager { constructor(adbPath='adb'){this.adbPath=adbPath;this.last=[];} async list(){const s=await getStatus(this.adbPath);this.last=s.devices;return s;} get(serial){return this.last.find(d=>d.serial===serial)||null;} }
module.exports={DeviceManager};
