const { pollForEvents } = require('./src/services/blockchainListener');

pollForEvents()
  .then(() => {
    console.log('Poll completed');
    process.exit(0);
  })
  .catch(err => {
    console.error('Poll error:', err);
    process.exit(1);
  });
