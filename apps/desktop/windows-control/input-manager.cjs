'use strict';
const {validateInput}=require('../../../shared/protocol/input-schema');
class InputManager{constructor(bridge){this.bridge=bridge;}handle(input){const result=validateInput(input);if(!result.ok)throw new Error(result.error);return this.bridge.send(input);}releaseAll(){return this.bridge.releaseAll();}}
module.exports={InputManager};
