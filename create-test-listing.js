const { ethers } = require("ethers");

// Contract ABI (only the listEnergy function)
const contractABI = [
  "function listEnergy(uint256 _amount, uint256 _pricePerKWh) external"
];

async function createTestListing() {
  const RPC_URL = "https://rpc-amoy.polygon.technology/";
  const PRIVATE_KEY = process.env.PRIVATE_KEY;
  const CONTRACT_ADDRESS = "0x988532F9eB25B2d249DB6aDE7fE1937c698D3Dc9";
  
  const provider = new ethers.JsonRpcProvider(RPC_URL);
  const wallet = new ethers.Wallet(PRIVATE_KEY, provider);
  const contract = new ethers.Contract(CONTRACT_ADDRESS, contractABI, wallet);
  
  console.log("Creating test listing...");
  console.log("From account:", wallet.address);
  console.log("Contract:", CONTRACT_ADDRESS);
  
  try {
    // List 5 kWh at 0.002 POL per kWh
    const amount = ethers.parseUnits("5", "wei"); // 5 kWh = 5000 Wh
    const price = ethers.parseEther("0.002"); // 0.002 POL per kWh
    
    const tx = await contract.listEnergy(amount, price);
    console.log("Transaction hash:", tx.hash);
    
    const receipt = await tx.wait();
    console.log("Confirmed in block:", receipt.blockNumber);
    console.log("Gas used:", receipt.gasUsed.toString());
    
    // Find the EnergyListed event
    for (const log of receipt.logs) {
      try {
        const parsed = contract.interface.parseLog(log);
        if (parsed && parsed.name === "EnergyListed") {
          console.log("✅ Listing created with ID:", parsed.args.id.toString());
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

createTestListing();
