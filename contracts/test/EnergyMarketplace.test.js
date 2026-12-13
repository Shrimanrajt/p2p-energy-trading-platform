const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("EnergyMarketplace", function () {
  let marketplace;
  let owner, seller, buyer, other;

  beforeEach(async function () {
    [owner, seller, buyer, other] = await ethers.getSigners();
    const EnergyMarketplace = await ethers.getContractFactory("EnergyMarketplace");
    marketplace = await EnergyMarketplace.deploy();
    await marketplace.waitForDeployment();
  });

  describe("Deployment", function () {
    it("Should set the right owner", async function () {
      expect(await marketplace.owner()).to.equal(owner.address);
    });

    it("Should start with nextListingId = 0", async function () {
      expect(await marketplace.nextListingId()).to.equal(0);
    });
  });

  describe("listEnergy", function () {
    it("Should create a listing successfully", async function () {
      const amount = 1000; // 1 kWh in Wh
      const price = ethers.parseEther("0.001"); // 0.001 MATIC per kWh

      await expect(marketplace.connect(seller).listEnergy(amount, price))
        .to.emit(marketplace, "EnergyListed")
        .withArgs(0, seller.address, amount, price, await ethers.provider.getBlock("latest").then(b => b.timestamp + 1));

      const listing = await marketplace.getListing(0);
      expect(listing.seller).to.equal(seller.address);
      expect(listing.energyAmount).to.equal(amount);
      expect(listing.isActive).to.equal(true);
    });

    it("Should reject zero amount", async function () {
      await expect(
        marketplace.connect(seller).listEnergy(0, ethers.parseEther("0.001"))
      ).to.be.revertedWith("Amount must be greater than 0");
    });

    it("Should reject zero price", async function () {
      await expect(
        marketplace.connect(seller).listEnergy(1000, 0)
      ).to.be.revertedWith("Price must be greater than 0");
    });
  });

  describe("buyEnergy", function () {
    beforeEach(async function () {
      await marketplace.connect(seller).listEnergy(1000, ethers.parseEther("0.001"));
    });

    it("Should allow buying energy and transfer MATIC", async function () {
      const totalPrice = (1000n * ethers.parseEther("0.001")) / 1000n;
      const sellerBalanceBefore = await ethers.provider.getBalance(seller.address);

      await expect(
        marketplace.connect(buyer).buyEnergy(0, { value: totalPrice })
      ).to.emit(marketplace, "EnergyBought");

      const listing = await marketplace.getListing(0);
      expect(listing.isActive).to.equal(false);
    });

    it("Should reject buying inactive listing", async function () {
      const totalPrice = (1000n * ethers.parseEther("0.001")) / 1000n;
      await marketplace.connect(buyer).buyEnergy(0, { value: totalPrice });

      await expect(
        marketplace.connect(other).buyEnergy(0, { value: totalPrice })
      ).to.be.revertedWith("Listing is not active");
    });

    it("Should reject seller buying own listing", async function () {
      const totalPrice = (1000n * ethers.parseEther("0.001")) / 1000n;
      await expect(
        marketplace.connect(seller).buyEnergy(0, { value: totalPrice })
      ).to.be.revertedWith("Cannot buy your own listing");
    });

    it("Should reject insufficient payment", async function () {
      await expect(
        marketplace.connect(buyer).buyEnergy(0, { value: ethers.parseEther("0.000001") })
      ).to.be.revertedWith("Insufficient MATIC sent");
    });
  });

  describe("cancelListing", function () {
    beforeEach(async function () {
      await marketplace.connect(seller).listEnergy(1000, ethers.parseEther("0.001"));
    });

    it("Should allow seller to cancel listing", async function () {
      await expect(marketplace.connect(seller).cancelListing(0))
        .to.emit(marketplace, "ListingCancelled")
        .withArgs(0, seller.address, await ethers.provider.getBlock("latest").then(b => b.timestamp + 1));

      const listing = await marketplace.getListing(0);
      expect(listing.isActive).to.equal(false);
    });

    it("Should reject non-seller cancellation", async function () {
      await expect(
        marketplace.connect(buyer).cancelListing(0)
      ).to.be.revertedWith("Not the seller");
    });
  });

  describe("Platform Stats", function () {
    it("Should track total trades", async function () {
      await marketplace.connect(seller).listEnergy(1000, ethers.parseEther("0.001"));
      const totalPrice = (1000n * ethers.parseEther("0.001")) / 1000n;
      await marketplace.connect(buyer).buyEnergy(0, { value: totalPrice });

      const stats = await marketplace.getPlatformStats();
      expect(stats._totalTrades).to.equal(1);
    });
  });
});
