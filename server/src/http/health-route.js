'use strict';
module.exports=(req,res)=>res.json({ok:true,service:'laptop-screen-mirror',time:new Date().toISOString()});
