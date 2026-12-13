const db = require('./src/config/database');

async function insertTestListing() {
  try {
    const result = await db.query(
      `INSERT INTO active_listings (blockchain_id, seller_address, amount_kwh, price_per_kwh_matic, tx_hash, status)
       VALUES ($1, $2, $3, $4, $5, 'active')
       ON CONFLICT (blockchain_id) DO UPDATE SET status = 'active'
       RETURNING *`,
      [
        0, // listing ID
        '0x59a0efacf33aa416d933a05c17b305893a20783d', // seller address (lowercase)
        5, // 5 kWh
        0.002, // 0.002 POL per kWh
        '0xa776152e88d8a7dbb2ea23d50d35640621a14bebe0f9955436a9e217d11f0b42' // tx hash
      ]
    );
    
    console.log('✅ Test listing inserted:', result.rows[0]);
    
    // Also insert the user
    await db.query(
      "INSERT INTO users (wallet_address) VALUES ($1) ON CONFLICT DO NOTHING",
      ['0x59a0efacf33aa416d933a05c17b305893a20783d']
    );
    
    console.log('✅ User inserted');
  } catch (error) {
    console.error('Error:', error);
  }
}

insertTestListing().then(() => process.exit(0));
