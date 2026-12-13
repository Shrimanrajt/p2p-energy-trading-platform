const { ethers } = require("hardhat");

async function main() {
  const contractAddress = "0x988532F9eB25B2d249DB6aDE7fE1937c698D3Dc9";
  const [deployer] = await ethers.getSigners();
  
  console.log("Creating test listing with account:", deployer.address);
  
  const EnergyMarketplace = await ethers.getContractFactory("EnergyMarketplace");
  const contract = EnergyMarketplace.attach(contractAddress);
  
  try {
    // List 5 kWh at 0.002 POL per kWh
    const amount = 5000; // 5 kWh in Wh
    const price = ethers.parseEther("0.002"); // 0.002 POL per kWh
    
    const tx = await contract.listEnergy(amount, price);
    console.log("Transaction hash:", tx.hash);
    
    const receipt = await tx.wait();
    console.log("✅ Listing created in block:", receipt.blockNumber);
    
    // Find the EnergyListed event
    for (const log of receipt.logs) {
      try {
        const parsed = contract.interface.parseLog(log);
        if (parsed && parsed.name === "EnergyListed") {
          console.log("✅ Listing ID:", parsed.args.id.toString());
          console.log("Amount:", ethers.formatUnits(parsed.args.amount, "wei"), "Wh");
          console.log("Price:", ethers.formatEther(parsed.args.pricePerKWh), "POL per kWh");
          break;
        }
      } catch {}
    }
  } catch (error) {
    console.error("Error creating listing:", error);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
