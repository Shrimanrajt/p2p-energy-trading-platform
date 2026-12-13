const { ethers } = require("ethers");
const db = require("../config/database");
const logger = require("../utils/logger");
const { broadcastToAll } = require("./websocket");
const fs = require("fs");
const path = require("path");

// Contract was deployed at block 34359325 on Polygon Amoy
const DEPLOYMENT_BLOCK = 34359000;

// Multiple RPC URLs to rotate on 429 errors
const RPC_URLS = [
  process.env.POLYGON_AMOY_RPC_URL || "https://rpc-amoy.polygon.technology/",
  "https://polygon-amoy.blockpi.network/v1/rpc/public",
  "https://rpc.ankr.com/polygon_amoy",
];
let rpcIndex = 0;

function getRpcUrl() {
  return RPC_URLS[rpcIndex % RPC_URLS.length];
}

function rotateRpc() {
  rpcIndex = (rpcIndex + 1) % RPC_URLS.length;
  logger.info(`🔄 Rotating to RPC: ${getRpcUrl()}`);
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Retry a function up to maxRetries times with exponential backoff on 429
async function withRetry(fn, maxRetries = 4) {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const is429 = err.message?.includes("429") || err.status === 429 || err.code === 429;
      if (is429 && attempt < maxRetries) {
        const delay = Math.min(2000 * Math.pow(2, attempt), 30000); // 2s, 4s, 8s, 16s
        logger.warn(`⚠️  Rate limited (429). Retrying in ${delay}ms... (attempt ${attempt + 1}/${maxRetries})`);
        rotateRpc();
        await sleep(delay);
      } else {
        throw err;
      }
    }
  }
}

function getContractConfig() {
  const contractConfigPath = path.join(__dirname, "../../src/config/contract.json");
  if (!fs.existsSync(contractConfigPath)) return null;
  return JSON.parse(fs.readFileSync(contractConfigPath, "utf8"));
}

async function isAlreadySynced() {
  try {
    const result = await db.query("SELECT COUNT(*) FROM blockchain_events");
    return parseInt(result.rows[0].count) > 0;
  } catch {
    return false;
  }
}

async function processEnergyListedEvent(event, contractAddress) {
  const { id, seller, amount, price } = event.args;
  const sellerLower = seller.toLowerCase();

  const existing = await db.query(
    "SELECT id FROM blockchain_events WHERE tx_hash = $1",
    [event.transactionHash]
  );
  if (existing.rows.length > 0) return; // already processed

  await db.query("INSERT INTO users (wallet_address) VALUES ($1) ON CONFLICT DO NOTHING", [sellerLower]);

  const amountKwh = Number(amount) / 1000;
  const pricePerKwh = parseFloat(ethers.formatEther(price));

  const result = await db.query(
    `INSERT INTO active_listings (blockchain_id, seller_address, amount_kwh, price_per_kwh_matic, tx_hash, status)
     VALUES ($1, $2, $3, $4, $5, 'active')
     ON CONFLICT (blockchain_id) DO UPDATE
       SET seller_address = EXCLUDED.seller_address,
           amount_kwh = EXCLUDED.amount_kwh,
           price_per_kwh_matic = EXCLUDED.price_per_kwh_matic,
           tx_hash = EXCLUDED.tx_hash,
           status = 'active'
     RETURNING *`,
    [Number(id), sellerLower, amountKwh, pricePerKwh, event.transactionHash]
  );

  await db.query(
    `INSERT INTO blockchain_events (event_name, tx_hash, block_number, contract_address, event_data, processed)
     VALUES ($1, $2, $3, $4, $5, true) ON CONFLICT (tx_hash) DO NOTHING`,
    ["EnergyListed", event.transactionHash, event.blockNumber, contractAddress,
     JSON.stringify({ id: Number(id), seller: sellerLower, amount: Number(amount), price: price.toString() })]
  );

  broadcastToAll({ type: "NEW_LISTING", data: result.rows[0] });
  logger.info(`✅ EnergyListed synced: listing ${id} by ${sellerLower}`);
}

async function processEnergyBoughtEvent(event, contractAddress) {
  const { id, buyer, seller, amount, totalPaid } = event.args;
  const buyerLower = buyer.toLowerCase();
  const sellerLower = seller.toLowerCase();

  const existing = await db.query(
    "SELECT id FROM blockchain_events WHERE tx_hash = $1",
    [event.transactionHash]
  );
  if (existing.rows.length > 0) return;

  const amountKwh = Number(amount) / 1000;
  const totalPaidMatic = parseFloat(ethers.formatEther(totalPaid));
  const pricePerKwh = amountKwh > 0 ? totalPaidMatic / amountKwh : 0;

  await db.query("INSERT INTO users (wallet_address) VALUES ($1) ON CONFLICT DO NOTHING", [buyerLower]);
  await db.query("INSERT INTO users (wallet_address) VALUES ($1) ON CONFLICT DO NOTHING", [sellerLower]);

  await db.query(
    "UPDATE active_listings SET status = 'sold', updated_at = CURRENT_TIMESTAMP WHERE blockchain_id = $1",
    [Number(id)]
  );

  await db.query(
    `INSERT INTO trade_history (tx_hash, blockchain_listing_id, buyer_address, seller_address, amount_kwh, price_per_kwh_matic, total_paid_matic, status, block_number)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'completed', $8) ON CONFLICT (tx_hash) DO NOTHING`,
    [event.transactionHash, Number(id), buyerLower, sellerLower, amountKwh, pricePerKwh, totalPaidMatic, event.blockNumber]
  );

  await db.query(
    "UPDATE users SET total_energy_sold = total_energy_sold + $1, total_earned_matic = total_earned_matic + $2, carbon_saved = carbon_saved + $3 WHERE wallet_address = $4",
    [amountKwh, totalPaidMatic, amountKwh * 0.5, sellerLower]
  );
  await db.query(
    "UPDATE users SET total_energy_bought = total_energy_bought + $1, total_spent_matic = total_spent_matic + $2 WHERE wallet_address = $3",
    [amountKwh, totalPaidMatic, buyerLower]
  );

  await db.query(
    `INSERT INTO blockchain_events (event_name, tx_hash, block_number, contract_address, event_data, processed)
     VALUES ($1, $2, $3, $4, $5, true) ON CONFLICT (tx_hash) DO NOTHING`,
    ["EnergyBought", event.transactionHash, event.blockNumber, contractAddress,
     JSON.stringify({ id: Number(id), buyer: buyerLower, seller: sellerLower, amount: Number(amount), totalPaid: totalPaid.toString() })]
  );

  broadcastToAll({ type: "TRADE_COMPLETED", data: { listingId: Number(id), buyer: buyerLower, seller: sellerLower, amountKwh, totalPaidMatic, txHash: event.transactionHash } });
  logger.info(`✅ EnergyBought synced: listing ${id}, buyer ${buyerLower}`);
}

async function processListingCancelledEvent(event, contractAddress) {
  const { id, seller } = event.args;

  const existing = await db.query(
    "SELECT id FROM blockchain_events WHERE tx_hash = $1",
    [event.transactionHash]
  );
  if (existing.rows.length > 0) return;

  // Only cancel if the listing's EnergyListed event came from the same contract
  const listingCheck = await db.query(
    `SELECT al.id FROM active_listings al
     JOIN blockchain_events be ON be.event_data::jsonb->>'id' = $1::text
     WHERE al.blockchain_id = $2
       AND be.event_name = 'EnergyListed'
       AND be.contract_address = $3
     LIMIT 1`,
    [Number(id).toString(), Number(id), contractAddress]
  );

  if (listingCheck.rows.length === 0) {
    logger.warn(`⚠️  Skipping ListingCancelled for id=${id} — no matching EnergyListed from this contract`);
    // Still record event so we don't process it again
    await db.query(
      `INSERT INTO blockchain_events (event_name, tx_hash, block_number, contract_address, event_data, processed)
       VALUES ($1, $2, $3, $4, $5, true) ON CONFLICT (tx_hash) DO NOTHING`,
      ["ListingCancelled", event.transactionHash, event.blockNumber, contractAddress,
       JSON.stringify({ id: Number(id), seller: seller.toLowerCase(), skipped: true })]
    );
    return;
  }

  await db.query(
    "UPDATE active_listings SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE blockchain_id = $1",
    [Number(id)]
  );

  await db.query(
    `INSERT INTO blockchain_events (event_name, tx_hash, block_number, contract_address, event_data, processed)
     VALUES ($1, $2, $3, $4, $5, true) ON CONFLICT (tx_hash) DO NOTHING`,
    ["ListingCancelled", event.transactionHash, event.blockNumber, contractAddress,
     JSON.stringify({ id: Number(id), seller: seller.toLowerCase() })]
  );

  broadcastToAll({ type: "LISTING_CANCELLED", data: { id: Number(id) } });
  logger.info(`✅ ListingCancelled synced: listing ${id}`);
}

// Reconcile DB with actual on-chain state for all known listings
async function reconcileWithChain() {
  const contractConfig = getContractConfig();
  if (!contractConfig || !contractConfig.address) return;
  try {
    const provider = new ethers.JsonRpcProvider(getRpcUrl());
    const contract = new ethers.Contract(contractConfig.address, contractConfig.abi, provider);
    const rows = await db.query("SELECT id, blockchain_id, status FROM active_listings WHERE status IN ('active','cancelled') ORDER BY blockchain_id");
    if (rows.rows.length === 0) return;
    logger.info(`🔍 Reconciling ${rows.rows.length} listings with on-chain state...`);
    for (const row of rows.rows) {
      try {
        const l = await contract.getListing(row.blockchain_id);
        const onChainActive = l[4]; // index 4 = isActive bool
        if (onChainActive && row.status !== 'active') {
          await db.query("UPDATE active_listings SET status='active', updated_at=CURRENT_TIMESTAMP WHERE id=$1", [row.id]);
          logger.info(`🔧 Reconciled: listing blockchain_id=${row.blockchain_id} → active`);
        } else if (!onChainActive && row.status === 'active') {
          // Check if sold (buyer != zero address at index 5)
          const isSold = l[5] && l[5] !== '0x0000000000000000000000000000000000000000';
          const newStatus = isSold ? 'sold' : 'cancelled';
          await db.query("UPDATE active_listings SET status=$1, updated_at=CURRENT_TIMESTAMP WHERE id=$2", [newStatus, row.id]);
          logger.info(`🔧 Reconciled: listing blockchain_id=${row.blockchain_id} → ${newStatus}`);
        }
        await sleep(200);
      } catch (err) {
        logger.warn(`Reconcile skip blockchain_id=${row.blockchain_id}: ${err.message}`);
      }
    }
    logger.info("✅ Reconciliation complete");
  } catch (err) {
    logger.warn(`Reconciliation error: ${err.message}`);
  }
}

// Full historical sync from deployment block
async function syncAllHistoricalEvents() {
  const contractConfig = getContractConfig();
  if (!contractConfig || !contractConfig.address) {
    logger.warn("No contract config found for historical sync");
    return;
  }

  // Skip if already synced to avoid hammering RPC on every restart
  const alreadySynced = await isAlreadySynced();
  if (alreadySynced) {
    logger.info("⏭️  Historical sync skipped — events already in DB");
    return;
  }

  logger.info(`🔄 Starting full historical sync from block ${DEPLOYMENT_BLOCK}...`);

  try {
    const provider = new ethers.JsonRpcProvider(getRpcUrl());
    const contract = new ethers.Contract(contractConfig.address, contractConfig.abi, provider);

    const latestBlock = await withRetry(() => provider.getBlockNumber());
    logger.info(`📦 Latest block: ${latestBlock}`);

    // Smaller chunks (500 blocks) to stay under rate limits
    const CHUNK = 500;
    let from = DEPLOYMENT_BLOCK;

    while (from <= latestBlock) {
      const to = Math.min(from + CHUNK - 1, latestBlock);

      let listed = [], bought = [], cancelled = [];
      try {
        // Sequential requests (not parallel) to avoid 429
        listed   = await withRetry(() => contract.queryFilter(contract.filters.EnergyListed(),        from, to));
        await sleep(300);
        bought   = await withRetry(() => contract.queryFilter(contract.filters.EnergyBought(),        from, to));
        await sleep(300);
        cancelled = await withRetry(() => contract.queryFilter(contract.filters.ListingCancelled(),   from, to));
      } catch (err) {
        logger.error(`Chunk ${from}-${to} failed after retries: ${err.message}`);
        from = to + 1;
        await sleep(2000);
        continue;
      }

      if (listed.length + bought.length + cancelled.length > 0) {
        logger.info(`📡 Blocks ${from}-${to}: ${listed.length} listed, ${bought.length} bought, ${cancelled.length} cancelled`);
      }

      for (const e of listed)    { try { await processEnergyListedEvent(e,     contractConfig.address); } catch (err) { logger.error("Listed event error:",    err.message); } }
      for (const e of bought)    { try { await processEnergyBoughtEvent(e,     contractConfig.address); } catch (err) { logger.error("Bought event error:",    err.message); } }
      for (const e of cancelled) { try { await processListingCancelledEvent(e, contractConfig.address); } catch (err) { logger.error("Cancelled event error:", err.message); } }

      from = to + 1;
      // 500ms pause between chunks to avoid rate limits
      await sleep(500);
    }

    logger.info("✅ Historical sync complete");
  } catch (err) {
    logger.error("Historical sync error:", err.message);
  }
}

// Poll recent blocks (last 300 blocks) every 60 seconds for new events
async function pollForEvents() {
  const contractConfig = getContractConfig();
  if (!contractConfig || !contractConfig.address) return;

  try {
    const provider = new ethers.JsonRpcProvider(getRpcUrl());
    const contract = new ethers.Contract(contractConfig.address, contractConfig.abi, provider);
    const latestBlock = await withRetry(() => provider.getBlockNumber());
    const fromBlock = Math.max(DEPLOYMENT_BLOCK, latestBlock - 300);

    // Sequential to avoid 429
    const listed    = await withRetry(() => contract.queryFilter(contract.filters.EnergyListed(),       fromBlock, latestBlock));
    await sleep(300);
    const bought    = await withRetry(() => contract.queryFilter(contract.filters.EnergyBought(),       fromBlock, latestBlock));
    await sleep(300);
    const cancelled = await withRetry(() => contract.queryFilter(contract.filters.ListingCancelled(),   fromBlock, latestBlock));

    for (const e of listed)    { try { await processEnergyListedEvent(e,     contractConfig.address); } catch (err) { logger.error("Poll listed error:",    err.message); } }
    for (const e of bought)    { try { await processEnergyBoughtEvent(e,     contractConfig.address); } catch (err) { logger.error("Poll bought error:",    err.message); } }
    for (const e of cancelled) { try { await processListingCancelledEvent(e, contractConfig.address); } catch (err) { logger.error("Poll cancelled error:", err.message); } }
  } catch (err) {
    if (err.message?.includes("429")) {
      logger.warn("⚠️  Poll rate limited (429) — will retry next cycle");
      rotateRpc();
    } else {
      logger.error("Poll error:", err.message);
    }
  }
}

async function startBlockchainListener() {
  const contractConfig = getContractConfig();
  if (!contractConfig) {
    logger.warn("Contract config not found. Skipping blockchain listener.");
    return;
  }
  logger.info(`🔗 Blockchain listener starting for contract: ${contractConfig.address}`);

  // Run full historical sync on startup
  await syncAllHistoricalEvents();

  // Reconcile DB with actual on-chain state (fixes any stale cancelled/sold flags)
  await reconcileWithChain();

  // Poll every 60 seconds for new events (avoid 429 rate limits)
  setInterval(pollForEvents, 60000);
  logger.info("⏱️  Polling for new events every 60 seconds");
}

module.exports = { startBlockchainListener, pollForEvents, syncAllHistoricalEvents };
