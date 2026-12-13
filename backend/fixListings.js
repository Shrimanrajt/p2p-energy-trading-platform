/**
 * Fix DB listings to match on-chain state.
 * Listing 2 (2 kWh) and Listing 3 (1 kWh) are active on-chain but cancelled in DB.
 * Listing 1 (1 kWh) was bought (filledAmount=1000) so status=sold.
 */
const db = require('./src/config/database');

async function fix() {
  // Fix listing 2 - active on-chain
  await db.query(
    "UPDATE active_listings SET status = 'active', updated_at = CURRENT_TIMESTAMP WHERE blockchain_id = 2",
    []
  );
  console.log('Fixed listing 2 -> active');

  // Fix listing 3 - active on-chain
  await db.query(
    "UPDATE active_listings SET status = 'active', updated_at = CURRENT_TIMESTAMP WHERE blockchain_id = 3",
    []
  );
  console.log('Fixed listing 3 -> active');

  // Fix listing 1 - was bought (filledAmount=1000)
  await db.query(
    "UPDATE active_listings SET status = 'sold', updated_at = CURRENT_TIMESTAMP WHERE blockchain_id = 1",
    []
  );
  console.log('Fixed listing 1 -> sold');

  // Ensure listing 0 is cancelled (filledAmount=0, isActive=false)
  await db.query(
    "UPDATE active_listings SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE blockchain_id = 0",
    []
  );
  console.log('Fixed listing 0 -> cancelled');

  // Also insert listing 1 if it doesn't exist (bought by user1 from user2)
  await db.query(
    `INSERT INTO active_listings (blockchain_id, seller_address, amount_kwh, price_per_kwh_matic, status)
     VALUES (1, '0xe095f6627aaba06d5ff614967600e2c1b94cd74b', 1, 0.0015, 'sold')
     ON CONFLICT (blockchain_id) DO UPDATE SET status = 'sold', seller_address = '0xe095f6627aaba06d5ff614967600e2c1b94cd74b'`,
    []
  );
  console.log('Ensured listing 1 exists as sold');

  // Ensure user1 exists
  await db.query(
    "INSERT INTO users (wallet_address) VALUES ('0xe095f6627aaba06d5ff614967600e2c1b94cd74b') ON CONFLICT DO NOTHING",
    []
  );

  // Ensure user2 exists
  await db.query(
    "INSERT INTO users (wallet_address) VALUES ('0x59a0efacf33aa416d933a05c17b305893a20783d') ON CONFLICT DO NOTHING",
    []
  );

  console.log('\nFinal state:');
  const result = await db.query('SELECT blockchain_id, seller_address, amount_kwh, price_per_kwh_matic, status FROM active_listings ORDER BY blockchain_id');
  console.table(result.rows);
}

fix().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
