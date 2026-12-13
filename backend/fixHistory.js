/**
 * Sync the EnergyBought event for listing 1 into trade_history.
 * listing 1: seller=user1(0xE095...), buyer=user2(0x59A0...), 1 kWh at 0.0015 POL
 * We query the blockchain for the actual EnergyBought event and insert it.
 */
const { ethers } = require("ethers");
const db = require("./src/config/database");

const RPC_URL = "https://rpc-amoy.polygon.technology/";
const CONTRACT_ADDRESS = "0x988532F9eB25B2d249DB6aDE7fE1937c698D3Dc9";
const DEPLOYMENT_BLOCK = 34359000;

const ABI = [
  "event EnergyBought(uint256 indexed id, address indexed buyer, address indexed seller, uint256 amount, uint256 totalPaid, uint256 timestamp)"
];

async function main() {
  const provider = new ethers.JsonRpcProvider(RPC_URL);
  const contract = new ethers.Contract(CONTRACT_ADDRESS, ABI, provider);

  const latest = await provider.getBlockNumber();
  console.log("Latest block:", latest);

  const events = await contract.queryFilter(
    contract.filters.EnergyBought(),
    DEPLOYMENT_BLOCK,
    latest
  );

  console.log(`Found ${events.length} EnergyBought events`);

  for (const event of events) {
    const { id, buyer, seller, amount, totalPaid } = event.args;
    const buyerLower = buyer.toLowerCase();
    const sellerLower = seller.toLowerCase();
    const amountKwh = Number(amount) / 1000;
    const totalPaidMatic = parseFloat(ethers.formatEther(totalPaid));
    const pricePerKwh = amountKwh > 0 ? totalPaidMatic / amountKwh : 0;

    console.log(`\nListing ${id}: buyer=${buyerLower}, seller=${sellerLower}, ${amountKwh} kWh, ${totalPaidMatic} POL`);

    // Ensure users exist
    await db.query("INSERT INTO users (wallet_address) VALUES ($1) ON CONFLICT DO NOTHING", [buyerLower]);
    await db.query("INSERT INTO users (wallet_address) VALUES ($1) ON CONFLICT DO NOTHING", [sellerLower]);

    // Insert into trade_history
    const result = await db.query(
      `INSERT INTO trade_history (tx_hash, blockchain_listing_id, buyer_address, seller_address, amount_kwh, price_per_kwh_matic, total_paid_matic, status, block_number)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'completed', $8)
       ON CONFLICT (tx_hash) DO NOTHING
       RETURNING *`,
      [event.transactionHash, Number(id), buyerLower, sellerLower, amountKwh, pricePerKwh, totalPaidMatic, event.blockNumber]
    );

    if (result.rows.length > 0) {
      console.log("✅ Inserted into trade_history:", result.rows[0].id);
    } else {
      console.log("ℹ️  Already exists in trade_history");
    }

    // Update listing status to sold
    await db.query(
      "UPDATE active_listings SET status = 'sold', updated_at = CURRENT_TIMESTAMP WHERE blockchain_id = $1",
      [Number(id)]
    );

    // Update user stats
    await db.query(
      "UPDATE users SET total_energy_sold = total_energy_sold + $1, total_earned_matic = total_earned_matic + $2 WHERE wallet_address = $3",
      [amountKwh, totalPaidMatic, sellerLower]
    );
    await db.query(
      "UPDATE users SET total_energy_bought = total_energy_bought + $1, total_spent_matic = total_spent_matic + $2 WHERE wallet_address = $3",
      [amountKwh, totalPaidMatic, buyerLower]
    );
  }

  console.log("\n✅ Done. Checking trade_history:");
  const history = await db.query("SELECT * FROM trade_history ORDER BY created_at DESC");
  console.table(history.rows.map(r => ({
    id: r.id,
    listing: r.blockchain_listing_id,
    buyer: r.buyer_address.slice(0,8)+"...",
    seller: r.seller_address.slice(0,8)+"...",
    kwh: r.amount_kwh,
    matic: r.total_paid_matic,
    status: r.status
  })));
}

main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
