// Load the browser engine in Node, keeping Metro's native resolution for app code.
const ExpoEnvironment = require(require('jest-expo/jest-preset').testEnvironment);
const { JSDOM } = require('jsdom');
module.exports = class BrowserTests extends ExpoEnvironment {
  async setup() {
    await super.setup();
    this.global.JSDOM = JSDOM;
  }
};
