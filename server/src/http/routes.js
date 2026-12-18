'use strict';
const express=require('express');
module.exports=({network})=>{const r=express.Router();r.get('/health',require('./health-route'));r.get('/network',network);r.post('/pairing',(_req,res)=>res.status(410).json({error:'Pairing is created by an active desktop host over the WebSocket connection.'}));return r;};
