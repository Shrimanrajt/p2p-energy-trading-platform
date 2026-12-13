const { ethers } = require("hardhat");

async function main() {
  const contractAddress = "0x988532F9eB25B2d249DB6aDE7fE1937c698D3Dc9";
  const provider = ethers.provider;

  const EnergyMarketplace = await ethers.getContractFactory("EnergyMarketplace");
  const contract = EnergyMarketplace.attach(contractAddress);

  const nextId = await contract.nextListingId();
  console.log("Total listings created:", nextId.toString());

  for (let i = 0; i < Number(nextId); i++) {
    try {
      const listing = await contract.getListing(i);
      console.log(`\nListing ${i}:`);
      console.log("  Seller:", listing.seller);
      console.log("  Amount (Wh):", listing.energyAmount.toString(), "=", (Number(listing.energyAmount)/1000), "kWh");
      console.log("  Price (Wei):", listing.pricePerKWh.toString(), "=", ethers.formatEther(listing.pricePerKWh), "POL/kWh");
      console.log("  isActive:", listing.isActive);
      console.log("  filledAmount:", listing.filledAmount.toString());
    } catch (e) {
      console.log(`Listing ${i}: error -`, e.message);
    }
  }
}

main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
