// Direct poll test
const { pollForEvents } = require('./src/services/blockchainListener');

async function test() {
  try {
    await pollForEvents();
    console.log('Poll completed successfully');
  } catch (error) {
    console.error('Poll failed:', error);
  }
}

test();
