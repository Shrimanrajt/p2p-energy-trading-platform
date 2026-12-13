const db = require('./src/config/database');

async function updateListing() {
  try {
    await db.query(
      'UPDATE active_listings SET seller_address = $1, amount_kwh = $2, price_per_kwh_matic = $3, tx_hash = $4 WHERE blockchain_id = 0',
      [
        '0x59a0efacf33aa416d933a05c17b305893a20783d', // seller address
        5, // 5 kWh
        0.002, // 0.002 POL per kWh
        '0xa776152e88d8a7dbb2ea23d50d35640621a14bebe0f9955436a9e217d11f0b42' // tx hash
      ]
    );
    console.log('✅ Listing updated successfully');
  } catch (error) {
    console.error('Error:', error);
  }
}

updateListing().then(() => process.exit(0));
