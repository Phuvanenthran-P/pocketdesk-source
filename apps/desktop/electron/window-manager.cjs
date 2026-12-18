'use strict';
const {BrowserWindow}=require('electron');
function createWindow(preload){const win=new BrowserWindow({width:1100,height:760,webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,allowRunningInsecureContent:false,preload}});return win;}
module.exports={createWindow};
